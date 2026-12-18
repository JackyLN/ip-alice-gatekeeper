import { setTimeout as wait } from 'node:timers/promises'
import {
  buildPrompt,
  createLiveLabelingRun,
  ProviderError,
  tokenReservation,
} from '@gatekeeper/ai-harness'
import type {
  LabelingPosting,
  LabelingPromptVersion,
  readLiveConfiguration,
} from '@gatekeeper/ai-harness'
import type { LabelingOutcome } from '@gatekeeper/ai-harness'
import type { PolicySnapshot } from '@gatekeeper/contracts'
import { withJournal } from './evaluation-journal.js'

export const estimateTokens = (
  posting: LabelingPosting,
  policy: PolicySnapshot,
  prompt: LabelingPromptVersion,
) =>
  tokenReservation(
    Buffer.byteLength(JSON.stringify(buildPrompt(posting, policy, prompt))),
  )

export function reserveNano(
  tokens: number,
  output: number,
  provider: {
    pricing: { inputUsdPerMillion: number; outputUsdPerMillion: number }
  },
) {
  return (
    tokens * Math.ceil(provider.pricing.inputUsdPerMillion * 1000) +
    output * Math.ceil(provider.pricing.outputUsdPerMillion * 1000)
  )
}

export async function runCheckpointed(options: {
  path: string
  freeze: unknown
  postings: readonly LabelingPosting[]
  config: ReturnType<typeof readLiveConfiguration>
  prompt: LabelingPromptVersion
  policy: PolicySnapshot
  ceilingUsd: number
  fetch?: typeof globalThis.fetch
}) {
  const { postings, policy, config, prompt, ceilingUsd } = options
  const provider = config.groq ?? config.openai
  if (
    !provider ||
    config.strategy === 'hybrid' ||
    config.budget.maxAttempts !== 1
  )
    throw new Error(
      'Checkpoint runner requires a single provider with one dispatch per posting',
    )
  const ceiling = Math.floor(ceilingUsd * 1e9)
  const signal = new AbortController()
  const abort = () => signal.abort()
  process.once('SIGINT', abort)
  process.once('SIGTERM', abort)
  try {
    return await withJournal(
      options.path,
      options.freeze,
      new Set(postings.map(({ jobId }) => jobId)),
      async (state, append) => {
        let spent = state.reservedNano
        const afterRestart =
          state.lastDispatch + (state.lastDispatch ? 60_000 : 0)
        const resumeAfter = Math.max(
          0,
          ...[...state.completed.values()].map((row) => row.resumeAfter ?? 0),
        )
        if (Date.now() < resumeAfter)
          return {
            stop: 'provider-quota',
            observed: state.completed.size,
            unresolved: state.pending.size,
            unstarted:
              postings.length - state.completed.size - state.pending.size,
            reservedUsd: spent / 1e9,
            resumeAfter: new Date(resumeAfter).toISOString(),
          }
        let starts: { at: number; tokens: number }[] = []
        let stop = 'complete'
        for (const posting of postings) {
          if (
            state.completed.has(posting.jobId) ||
            state.pending.has(posting.jobId)
          )
            continue
          const input = estimateTokens(posting, policy, prompt)
          const output = provider.maxOutputTokens
          if (input > tokenReservation(config.budget.maxInputBytes)) {
            const outcome: LabelingOutcome = {
              state: 'failed',
              code: 'INPUT_TOO_LARGE',
              trace: {
                executionId: 'input-cap',
                jobId: posting.jobId,
                promptVersion: prompt,
                policySnapshot: {
                  id: policy.id,
                  version: policy.version,
                  contentHash: policy.contentHash,
                },
                latencyMs: 0,
                attempts: [],
              },
            }
            await append({
              kind: 'not-admitted',
              jobId: posting.jobId,
              outcome,
            })
            state.completed.set(posting.jobId, {
              kind: 'outcome',
              jobId: posting.jobId,
              outcome,
            })
            continue
          }
          // Use the Phase 2B rate-accounting estimate for Groq and the full estimate for OpenAI.
          const rateInput = config.groq
            ? Math.ceil((input - 512) / 2) + 512
            : input
          const rateTokens = rateInput + output
          if (rateTokens > provider.tokensPerMinute) {
            stop = 'token-rate-cap-exceeded'
            break
          }
          const reservedNano = reserveNano(input, output, provider)
          if (spent + reservedNano > ceiling) {
            stop = 'spending-ceiling'
            break
          }
          if (signal.signal.aborted) {
            stop = 'interrupted'
            break
          }
          const waitStarted = performance.now()
          try {
            for (;;) {
              const now = Date.now()
              starts = starts.filter(({ at }) => now - at < 60_000)
              const ready =
                starts.length < provider.requestsPerMinute &&
                starts.reduce((sum, row) => sum + row.tokens, rateTokens) <=
                  provider.tokensPerMinute
              const next = Math.max(
                afterRestart,
                ready ? now : starts[0]!.at + 60_000,
              )
              if (next <= now) break
              await wait(next - now, undefined, { signal: signal.signal })
            }
          } catch {
            stop = 'interrupted'
            break
          }
          const externalWaitMs = Math.round(performance.now() - waitStarted)

          let dispatched = false
          let status: number | undefined
          let retryAt: number | undefined
          let remainingRequests: number | undefined
          const run = createLiveLabelingRun({
            config,
            ceilingUsd,
            promptVersion: prompt,
            resolvePolicy: async () => policy,
            reserve: async ({ signal: requestSignal }) => {
              requestSignal.throwIfAborted()
              await append({
                kind: 'dispatch',
                jobId: posting.jobId,
                reservedNano,
              })
              starts.push({ at: Date.now(), tokens: rateTokens })
              dispatched = true
              spent += reservedNano
              return () => undefined
            },
            fetch: async (url, init) => {
              if (!dispatched) throw new ProviderError('BUDGET_EXHAUSTED')
              const response = await (options.fetch ?? fetch)(url, init)
              status = response.status
              const left = response.headers.get(
                'x-ratelimit-remaining-requests',
              )
              if (left !== null && /^\d+$/u.test(left))
                remainingRequests = Number(left)
              if (
                status === 429 ||
                (config.groq &&
                  remainingRequests !== undefined &&
                  remainingRequests <= 1)
              ) {
                const retry = response.headers.get('retry-after')
                const seconds =
                  retry && /^\d+(?:\.\d+)?$/u.test(retry) ? Number(retry) : NaN
                const time = Number.isFinite(seconds)
                  ? Date.now() + seconds * 1000
                  : Date.parse(retry ?? '')
                const reset = response.headers.get('x-ratelimit-reset-requests')
                const units = {
                  d: 86_400_000,
                  h: 3_600_000,
                  m: 60_000,
                  s: 1000,
                  ms: 1,
                }
                const resetMs =
                  reset && /^(?:[\d.]+(?:ms|d|h|m|s))+$/u.test(reset)
                    ? [...reset.matchAll(/([\d.]+)(ms|d|h|m|s)/gu)].reduce(
                        (sum, [, count, unit]) =>
                          sum +
                          Number(count) * units[unit as keyof typeof units],
                        0,
                      )
                    : 0
                retryAt = Math.max(
                  Date.now() + 60_000,
                  Number.isFinite(time) ? time : 0,
                  Number.isFinite(resetMs) ? Date.now() + resetMs : 0,
                )
              }
              return response
            },
          })
          const outcome = await run.classify({
            posting,
            policySnapshotId: policy.id,
            signal: signal.signal,
          })
          if (!dispatched) {
            stop = signal.signal.aborted ? 'interrupted' : 'undispatched-error'
            break
          }
          const entry = {
            kind: 'outcome',
            jobId: posting.jobId,
            outcome,
            status,
            remainingRequests,
            externalWaitMs,
            resumeAfter: retryAt,
          } as const
          await append(entry)
          state.completed.set(posting.jobId, entry)
          if (
            status === 429 ||
            (config.groq &&
              remainingRequests !== undefined &&
              remainingRequests <= 1)
          ) {
            stop = 'provider-quota'
            break
          }
          if (
            outcome.trace.attempts.some(
              ({ usage }) =>
                (usage.inputTokens ?? 0) > input ||
                (usage.outputTokens ?? 0) > output,
            )
          ) {
            stop = 'reported-usage-exceeded-reservation'
            break
          }
          if (status !== undefined && [401, 402, 403].includes(status)) {
            stop = 'provider-access'
            break
          }
        }
        return {
          stop,
          observed: state.completed.size,
          unresolved: state.pending.size,
          unstarted:
            postings.length - state.completed.size - state.pending.size,
          reservedUsd: spent / 1e9,
          resumeAfter:
            [...state.completed.values()].at(-1)?.resumeAfter &&
            new Date(
              [...state.completed.values()].at(-1)!.resumeAfter!,
            ).toISOString(),
        }
      },
    )
  } finally {
    process.removeListener('SIGINT', abort)
    process.removeListener('SIGTERM', abort)
  }
}
