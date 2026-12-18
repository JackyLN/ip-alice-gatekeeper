import { randomUUID } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
import { policySnapshotSchema } from '@gatekeeper/contracts'
import type {
  ClassificationResult,
  PolicySnapshot,
} from '@gatekeeper/contracts'
import { buildPrompt, promptVersion, selectPostingFields } from './prompt.js'
import type { LabelingPosting, LabelingPromptVersion } from './prompt.js'
import { ProviderError, reportedUsage } from './provider.js'
import type { ModelProvider, ModelRequest, ModelResponse } from './provider.js'
import { validateClassification } from './validation.js'
import type { ValidationErrorCode, VerifiedEvidence } from './validation.js'

export interface LabelingInput {
  posting: LabelingPosting
  policySnapshotId: string
  signal?: AbortSignal
}

export type PolicyResolver = (
  id: string,
  signal: AbortSignal,
) => Promise<PolicySnapshot>

type AttemptError =
  | ProviderError['code']
  | ValidationErrorCode
  | 'ADMISSION_FAILURE'
  | 'INPUT_TOO_LARGE'
type FailureCode =
  | AttemptError
  | 'INVALID_INPUT'
  | 'POLICY_UNAVAILABLE'
  | 'INPUT_BUDGET_UNAVAILABLE'
  | 'DEADLINE_EXCEEDED'
  | 'MAX_ATTEMPTS'
  | 'CANCELLED'

type RetryReason =
  | AttemptError
  | 'TECHNICAL_FALLBACK'
  | 'ESCALATE_REVIEW'
  | 'ESCALATE_CONFIDENCE'
  | 'ESCALATE_VALIDATION'
  | 'ESCALATE_RISK'

export interface ExecutionBudget {
  maxAttempts: number
  maxPrimaryAttempts?: number
  maxEscalationAttempts?: number
  deadlineMs: number
  requestTimeoutMs: number
  maxOutputTokens: number
  maxInputBytes: number
  retryBaseMs: number
  retryMaxMs: number
}

export interface AttemptTrace {
  number: number
  provider: string
  model: string
  maxOutputTokens: number
  latencyMs: number
  providerLatencyMs?: number
  validationLatencyMs?: number
  admissionWaitMs?: number
  outcome: 'validated' | 'failed' | 'interrupted'
  error?: AttemptError | 'CANCELLED' | 'DEADLINE_EXCEEDED'
  finishReason?: ModelResponse['finishReason']
  usage: {
    status: 'reported' | 'partial' | 'unavailable'
    inputTokens?: number
    outputTokens?: number
    reasoningTokens?: number
  }
  cost:
    | {
        status: 'estimated'
        usd: number
        pricingSource: string
        pricingAsOf: string
      }
    | { status: 'unavailable' }
  retry?: { reason: RetryReason; delayMs: number }
  decision?: ClassificationResult
}

export interface ExecutionTrace {
  executionId: string
  jobId: string
  policySnapshot: {
    id: string
    version: string | null
    contentHash: string | null
  }
  promptVersion: string
  latencyMs: number
  attempts: AttemptTrace[]
}

export type LabelingOutcome =
  | {
      state: 'classified'
      decision: ClassificationResult
      evidence: VerifiedEvidence[]
      trace: ExecutionTrace
    }
  | { state: 'failed'; code: FailureCode; trace: ExecutionTrace }

export interface LabelingAgentOptions {
  promptVersion?: LabelingPromptVersion
  resolvePolicy: PolicyResolver
  provider: ModelProvider
  budget: ExecutionBudget
  /** Optional admission hook for a worker's request/token limiter. */
  admit?: (attempt: {
    provider: string
    model: string
    inputBytes: number
    maxOutputTokens: number
    signal: AbortSignal
  }) => Promise<void>
  reserve?: (attempt: {
    provider: string
    inputTokenEstimate: number
    maxOutputTokens: number
    signal: AbortSignal
  }) => Promise<(usage?: import('./provider.js').ModelUsage) => void>
  retainAttemptDecisions?: boolean
  /** Optional request tokenizer. The fallback uses serialized UTF-8 bytes as an input proxy. */
  estimateInputTokens?: (
    prompt: Pick<ModelRequest, 'messages' | 'outputSchema'>,
    provider: ModelProvider,
  ) => number
  retryValidationErrors?: boolean
  escalation?: {
    provider: ModelProvider
    onReview?: boolean
    onTechnicalFailure?: boolean
    onValidationFailure?: boolean
    flagAllowed?: (posting: LabelingPosting) => boolean
    belowConfidence?: number
  }
}

const validationErrors = new Set<AttemptError>([
  'INVALID_STRUCTURED_OUTPUT',
  'IDENTITY_MISMATCH',
  'UNKNOWN_POLICY_SECTION',
  'LABEL_POLICY_CONFLICT',
  'FABRICATED_EVIDENCE',
])
const transientErrors = new Set<AttemptError>([
  'TRANSPORT_FAILURE',
  'PROVIDER_TIMEOUT',
  'PROVIDER_RATE_LIMIT',
])

async function abortable<T>(
  operation: () => Promise<T>,
  signal: AbortSignal,
): Promise<T> {
  signal.throwIfAborted()
  let abort!: () => void
  const stopped = new Promise<never>((_, reject) => {
    abort = () => reject(signal.reason)
    signal.addEventListener('abort', abort, { once: true })
  })
  try {
    return await Promise.race([operation(), stopped])
  } finally {
    signal.removeEventListener('abort', abort)
  }
}

function validateBudget(budget: ExecutionBudget, threshold?: number) {
  if (
    ![
      budget.maxAttempts,
      budget.deadlineMs,
      budget.requestTimeoutMs,
      budget.maxOutputTokens,
      budget.maxInputBytes,
    ].every((value) => Number.isSafeInteger(value) && value > 0) ||
    budget.maxAttempts > 20 ||
    ![
      budget.maxPrimaryAttempts ?? budget.maxAttempts,
      budget.maxEscalationAttempts ?? budget.maxAttempts,
    ].every(
      (value) => Number.isSafeInteger(value) && value > 0 && value <= 20,
    ) ||
    budget.deadlineMs > 2_147_483_647 ||
    ![budget.retryBaseMs, budget.retryMaxMs].every(
      (value) => Number.isSafeInteger(value) && value >= 0,
    ) ||
    budget.retryMaxMs < budget.retryBaseMs ||
    (threshold !== undefined &&
      (!Number.isFinite(threshold) || threshold < 0 || threshold > 1))
  )
    throw new Error(
      'Invalid harness execution budget or escalation configuration',
    )
}

function attemptCost(
  provider: ModelProvider,
  usage: AttemptTrace['usage'],
): AttemptTrace['cost'] {
  const price = provider.pricing
  if (
    price &&
    usage.inputTokens !== undefined &&
    usage.outputTokens !== undefined &&
    [price.inputUsdPerMillion, price.outputUsdPerMillion].every(
      (value) => Number.isFinite(value) && value >= 0,
    ) &&
    price.source &&
    /^\d{4}-\d{2}-\d{2}$/u.test(price.asOf)
  ) {
    return {
      status: 'estimated',
      usd:
        (usage.inputTokens * price.inputUsdPerMillion +
          usage.outputTokens * price.outputUsdPerMillion) /
        1_000_000,
      pricingSource: price.source,
      pricingAsOf: price.asOf,
    }
  }
  return { status: 'unavailable' }
}

function retryDelay(
  budget: ExecutionBudget,
  attempt: number,
  retryAfterMs?: number,
) {
  const ceiling = Math.min(
    budget.retryMaxMs,
    budget.retryBaseMs * 2 ** (attempt - 1),
  )
  const providerDelay =
    typeof retryAfterMs === 'number' && retryAfterMs >= 0 ? retryAfterMs : 0
  return Math.max(
    Math.floor(ceiling * (0.5 + Math.random() * 0.5)),
    providerDelay,
  )
}

function escalationReason(
  decision: ClassificationResult,
  posting: LabelingPosting,
  escalation?: LabelingAgentOptions['escalation'],
): RetryReason | undefined {
  if (decision.label === 'ALLOWED' && escalation?.flagAllowed?.(posting))
    return 'ESCALATE_RISK'
  if (escalation?.onReview && decision.label === 'NEEDS_REVIEW')
    return 'ESCALATE_REVIEW'
  if (
    escalation?.belowConfidence !== undefined &&
    decision.confidence < escalation.belowConfidence
  )
    return 'ESCALATE_CONFIDENCE'
}

function readBudgetSignal(signal: AbortSignal, caller?: AbortSignal) {
  return caller?.aborted
    ? 'CANCELLED'
    : signal.aborted
      ? 'DEADLINE_EXCEEDED'
      : undefined
}

export function createLabelingAgent(options: LabelingAgentOptions) {
  const budget = { ...options.budget }
  const escalation = options.escalation && { ...options.escalation }
  validateBudget(budget, escalation?.belowConfidence)
  async function classify(
    input: LabelingInput,
    deadline: AbortSignal,
  ): Promise<LabelingOutcome> {
    const started = performance.now()
    const signal = input.signal
      ? AbortSignal.any([input.signal, deadline])
      : deadline
    const stopped = () =>
      readBudgetSignal(signal, input.signal) ??
      (performance.now() - started >= budget.deadlineMs
        ? 'DEADLINE_EXCEEDED'
        : undefined)
    const trace: ExecutionTrace = {
      executionId: randomUUID(),
      jobId: input.posting.jobId,
      policySnapshot: {
        id: input.policySnapshotId,
        version: null,
        contentHash: null,
      },
      promptVersion: options.promptVersion ?? promptVersion,
      attempts: [],
      latencyMs: 0,
    }
    const finish = () => ({
      ...trace,
      latencyMs: Math.round(performance.now() - started),
    })
    const fail = (code: FailureCode): LabelingOutcome => ({
      state: 'failed',
      code,
      trace: finish(),
    })

    const initialStop = stopped()
    if (initialStop) return fail(initialStop)
    if (
      !input.posting.jobId?.trim() ||
      input.posting.jobId.length > 128 ||
      !input.policySnapshotId?.trim() ||
      input.policySnapshotId.length > 128
    ) {
      return fail('INVALID_INPUT')
    }
    const posting = {
      jobId: input.posting.jobId,
      fields: selectPostingFields(input.posting),
    }
    if (
      Object.values(posting.fields).reduce(
        (bytes, value) => bytes + Buffer.byteLength(value),
        0,
      ) > budget.maxInputBytes
    ) {
      return fail('INPUT_TOO_LARGE')
    }
    let policy: PolicySnapshot
    try {
      // Zod copies the accepted snapshot, isolating it from subsequent resolver-side edits.
      policy = policySnapshotSchema.parse(
        await abortable(
          () => options.resolvePolicy(input.policySnapshotId, signal),
          signal,
        ),
      )
    } catch {
      return fail(stopped() ?? 'POLICY_UNAVAILABLE')
    }
    if (policy.id !== input.policySnapshotId) return fail('POLICY_UNAVAILABLE')
    trace.policySnapshot = {
      id: policy.id,
      version: policy.version,
      contentHash: policy.contentHash,
    }
    const prompt = buildPrompt(posting, policy, options.promptVersion)
    const inputBytes = Buffer.byteLength(JSON.stringify(prompt))
    if (inputBytes > budget.maxInputBytes) return fail('INPUT_TOO_LARGE')

    let provider = options.provider
    let escalated = false
    let laneAttempts = 0
    const primaryLimit = budget.maxPrimaryAttempts ?? budget.maxAttempts
    const escalationLimit = budget.maxEscalationAttempts ?? budget.maxAttempts
    for (let number = 1; number <= budget.maxAttempts; number++) {
      const stop = stopped()
      if (stop) return fail(stop)
      const identity = {
        provider: provider.identity.provider,
        model: provider.identity.model,
      }
      const inputLimit = provider.capabilities.maxInputTokens
      const maxOutputTokens = Math.min(
        budget.maxOutputTokens,
        provider.capabilities.maxOutputTokens,
      )
      let estimatedTokens = inputBytes
      if (inputLimit !== undefined && options.estimateInputTokens) {
        try {
          estimatedTokens = options.estimateInputTokens(prompt, provider)
        } catch {
          return fail('INPUT_BUDGET_UNAVAILABLE')
        }
      }
      if (
        inputLimit !== undefined &&
        (!Number.isSafeInteger(estimatedTokens) ||
          estimatedTokens < 0 ||
          estimatedTokens > inputLimit)
      ) {
        return fail('INPUT_TOO_LARGE')
      }
      laneAttempts++
      const attemptStarted = performance.now()
      let release:
        | Awaited<ReturnType<NonNullable<LabelingAgentOptions['reserve']>>>
        | undefined
      let reservationError: ProviderError | undefined
      if (options.reserve) {
        try {
          release = await options.reserve({
            provider: identity.provider,
            inputTokenEstimate: estimatedTokens,
            maxOutputTokens,
            signal,
          })
        } catch (error) {
          reservationError =
            error instanceof ProviderError
              ? error
              : new ProviderError('PROVIDER_REJECTION')
        }
      }
      const admissionComplete = performance.now()
      let providerStarted: number | undefined
      const remaining = Math.max(
        1,
        Math.ceil(budget.deadlineMs - (admissionComplete - started)),
      )
      const timeoutMs = Math.min(budget.requestTimeoutMs, remaining)
      const requestSignal = AbortSignal.any([
        signal,
        AbortSignal.timeout(timeoutMs),
      ])
      let response: ModelResponse | undefined
      let providerError: ProviderError | undefined
      let admission = Boolean(options.admit)
      try {
        if (reservationError) throw reservationError
        if (options.admit) {
          await abortable(
            () =>
              options.admit!({
                ...identity,
                inputBytes,
                maxOutputTokens,
                signal: requestSignal,
              }),
            requestSignal,
          )
        }
        admission = false
        requestSignal.throwIfAborted()
        providerStarted = performance.now()
        response = await abortable(
          () =>
            provider.generate({
              ...prompt,
              maxOutputTokens,
              timeoutMs,
              signal: requestSignal,
            }),
          requestSignal,
        )
      } catch (error) {
        providerError = requestSignal.aborted
          ? new ProviderError('PROVIDER_TIMEOUT')
          : error instanceof ProviderError
            ? error
            : new ProviderError('TRANSPORT_FAILURE')
      }
      const usageData = reportedUsage(response?.usage ?? providerError?.usage)
      release?.(usageData)
      const usage: AttemptTrace['usage'] = {
        status: !usageData
          ? 'unavailable'
          : usageData.inputTokens !== undefined &&
              usageData.outputTokens !== undefined
            ? 'reported'
            : 'partial',
        ...usageData,
      }
      const attempt: AttemptTrace = {
        number,
        ...identity,
        maxOutputTokens,
        latencyMs: Math.round(performance.now() - attemptStarted),
        providerLatencyMs:
          providerStarted === undefined
            ? undefined
            : Math.round(performance.now() - providerStarted),
        admissionWaitMs:
          options.reserve || options.admit
            ? Math.round(
                (providerStarted ?? admissionComplete) - attemptStarted,
              )
            : undefined,
        outcome: 'failed',
        usage,
        cost: attemptCost(provider, usage),
        finishReason: response?.finishReason ?? providerError?.finishReason,
      }
      trace.attempts.push(attempt)
      const interrupted = stopped()
      if (interrupted) {
        attempt.outcome = 'interrupted'
        attempt.error = interrupted
        return fail(interrupted)
      }
      const rejected =
        response?.finishReason === 'refusal' ||
        response?.finishReason === 'content_filter' ||
        response?.finishReason === 'tool_calls'
      const validationStarted = performance.now()
      const checked =
        response &&
        !requestSignal.aborted &&
        !rejected &&
        (response.finishReason === undefined ||
          response.finishReason === 'stop') &&
        Buffer.byteLength(response.text) <= 128 * 1024
          ? validateClassification(response.text, posting, policy)
          : undefined
      if (checked)
        attempt.validationLatencyMs = Math.round(
          performance.now() - validationStarted,
        )
      const afterValidation = stopped()
      if (afterValidation) {
        attempt.outcome = 'interrupted'
        attempt.error = afterValidation
        return fail(afterValidation)
      }
      if (checked?.valid) {
        attempt.outcome = 'validated'
        if (options.retainAttemptDecisions) attempt.decision = checked.result
        const reason = escalated
          ? undefined
          : escalationReason(checked.result, posting, escalation)
        if (reason && number < budget.maxAttempts && escalation) {
          attempt.retry = { reason, delayMs: 0 }
          provider = escalation.provider
          escalated = true
          laneAttempts = 0
          continue
        }
        return {
          state: 'classified',
          decision: checked.result,
          evidence: checked.evidence,
          trace: finish(),
        }
      }
      const error: AttemptError =
        (checked && !checked.valid ? checked.code : undefined) ??
        reservationError?.code ??
        (admission ? 'ADMISSION_FAILURE' : undefined) ??
        (requestSignal.aborted ? 'PROVIDER_TIMEOUT' : undefined) ??
        providerError?.code ??
        (rejected ? 'PROVIDER_REJECTION' : 'INVALID_STRUCTURED_OUTPUT')
      attempt.error = error
      const retryable =
        transientErrors.has(error) ||
        (options.retryValidationErrors !== false && validationErrors.has(error))
      if (!retryable) return fail(error)
      if (number === budget.maxAttempts) return fail('MAX_ATTEMPTS')
      if (laneAttempts >= (escalated ? escalationLimit : primaryLimit)) {
        const route =
          escalation?.onValidationFailure && validationErrors.has(error)
            ? 'ESCALATE_VALIDATION'
            : escalation?.onTechnicalFailure && transientErrors.has(error)
              ? 'TECHNICAL_FALLBACK'
              : undefined
        if (!escalated && route && escalation) {
          attempt.retry = { reason: route, delayMs: 0 }
          provider = escalation.provider
          escalated = true
          laneAttempts = 0
          continue
        }
        return fail('MAX_ATTEMPTS')
      }
      const delayMs = retryDelay(budget, number, providerError?.retryAfterMs)
      if (delayMs >= budget.deadlineMs - (performance.now() - started))
        return fail('DEADLINE_EXCEEDED')
      attempt.retry = { reason: error, delayMs }
      try {
        await wait(delayMs, undefined, { signal })
      } catch {
        return fail(stopped() ?? 'CANCELLED')
      }
    }
    return fail('MAX_ATTEMPTS')
  }
  return {
    async classify(input: LabelingInput): Promise<LabelingOutcome> {
      const deadline = new AbortController()
      const timer = setTimeout(() => deadline.abort(), budget.deadlineMs)
      try {
        return await classify(input, deadline.signal)
      } finally {
        clearTimeout(timer)
      }
    },
  }
}
