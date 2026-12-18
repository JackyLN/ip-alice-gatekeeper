import { ProviderError, reportedUsage } from './provider.js'
import type { ModelPricing, ModelProvider, ModelResponse } from './provider.js'

export interface OpenAICompatibleOptions {
  provider: string
  baseUrl: string
  apiKey: string
  model: string
  structuredOutput: 'json-schema' | 'json-object'
  maxInputTokens?: number
  maxOutputTokens: number
  outputTokenParameter?: 'max_completion_tokens' | 'max_tokens'
  reasoningEffort?: 'low' | 'medium' | 'high'
  pricing?: ModelPricing
  includeReasoning?: false
  errorProfile?: 'groq' | 'openai'
  fetch?: typeof globalThis.fetch
}

function retryAfter(value: string | null) {
  if (!value) return undefined
  if (/^\d+(\.\d+)?$/u.test(value)) return Math.ceil(Number(value) * 1000)
  const date = Date.parse(value)
  return Number.isFinite(date) ? Math.max(0, date - Date.now()) : undefined
}

const billingErrors = new Set([
  'insufficient_quota',
  'credit_balance_exhausted',
  'organization_spend_limit_exceeded',
  'project_spend_limit_exceeded',
  'api_key_spend_limit_exceeded',
  'organization_usage_limit_exceeded',
])

async function responseError(
  response: Response,
  profile?: OpenAICompatibleOptions['errorProfile'],
) {
  if (response.status === 429 && profile) {
    const body = (await decodeResponse(response.body).catch(
      () => undefined,
    )) as { error?: { type?: string; code?: string } } | undefined
    if (
      billingErrors.has(body?.error?.code ?? '') ||
      billingErrors.has(body?.error?.type ?? '')
    ) {
      return new ProviderError('PROVIDER_REJECTION')
    }
  } else {
    void response.body?.cancel().catch(() => {})
  }
  const wait = retryAfter(response.headers.get('retry-after'))
  if (response.status === 429)
    return new ProviderError('PROVIDER_RATE_LIMIT', wait)
  if (response.status === 408 || response.status === 504)
    return new ProviderError('PROVIDER_TIMEOUT', wait)
  if (response.status >= 500 || (profile === 'groq' && response.status === 498))
    return new ProviderError('TRANSPORT_FAILURE', wait)
  return new ProviderError('PROVIDER_REJECTION')
}

const maxResponseBytes = 512 * 1024

async function decodeResponse(body: ReadableStream<Uint8Array> | null) {
  if (!body) throw new ProviderError('INVALID_STRUCTURED_OUTPUT')
  const reader = body.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  const chunks: string[] = []
  let bytes = 0
  try {
    for (;;) {
      const { done, value } = await reader.read().catch(() => {
        throw new ProviderError('TRANSPORT_FAILURE')
      })
      if (done) break
      bytes += value.byteLength
      if (bytes > maxResponseBytes) {
        void reader.cancel().catch(() => {})
        throw new ProviderError('INVALID_STRUCTURED_OUTPUT')
      }
      chunks.push(decoder.decode(value, { stream: true }))
    }
    chunks.push(decoder.decode())
    return JSON.parse(chunks.join('')) as unknown
  } finally {
    reader.releaseLock()
  }
}

export function createOpenAICompatibleProvider(
  options: OpenAICompatibleOptions,
): ModelProvider {
  const {
    provider,
    apiKey,
    model,
    structuredOutput,
    maxInputTokens,
    maxOutputTokens,
    outputTokenParameter = 'max_completion_tokens',
    reasoningEffort,
    includeReasoning,
    errorProfile,
    fetch = globalThis.fetch,
    pricing,
  } = options
  const base = new URL(options.baseUrl)
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(base.hostname)
  if (
    !/^[A-Za-z0-9._:/-]{1,128}$/u.test(provider) ||
    !/^[A-Za-z0-9._:/-]{1,128}$/u.test(model) ||
    !apiKey.trim() ||
    !['json-schema', 'json-object'].includes(structuredOutput) ||
    !['max_completion_tokens', 'max_tokens'].includes(outputTokenParameter) ||
    (reasoningEffort !== undefined &&
      !['low', 'medium', 'high'].includes(reasoningEffort)) ||
    !Number.isSafeInteger(maxOutputTokens) ||
    maxOutputTokens < 1 ||
    (maxInputTokens !== undefined &&
      (!Number.isSafeInteger(maxInputTokens) || maxInputTokens < 1)) ||
    !(base.protocol === 'https:' || (loopback && base.protocol === 'http:')) ||
    base.username ||
    base.password ||
    base.search ||
    base.hash
  ) {
    throw new Error('Invalid OpenAI-compatible provider configuration')
  }
  base.pathname = `${base.pathname.replace(/\/+$/u, '')}/chat/completions`

  return {
    identity: { provider, model },
    capabilities: { structuredOutput, maxInputTokens, maxOutputTokens },
    pricing: pricing && { ...pricing },
    async generate(request): Promise<ModelResponse> {
      const signal = AbortSignal.any([
        request.signal,
        AbortSignal.timeout(request.timeoutMs),
      ])
      const responseFormat =
        structuredOutput === 'json-schema'
          ? {
              type: 'json_schema',
              json_schema: {
                name: 'gatekeeper_classification',
                strict: true,
                schema: request.outputSchema,
              },
            }
          : { type: 'json_object' }
      let response: Response
      try {
        response = await fetch(base, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model,
            messages: request.messages,
            response_format: responseFormat,
            reasoning_effort: reasoningEffort,
            include_reasoning: includeReasoning,
            store: errorProfile === 'openai' ? false : undefined,
            [outputTokenParameter]: Math.min(
              request.maxOutputTokens,
              maxOutputTokens,
            ),
          }),
          signal,
          redirect: 'error',
          cache: 'no-store',
        })
      } catch {
        throw new ProviderError(
          signal.aborted ? 'PROVIDER_TIMEOUT' : 'TRANSPORT_FAILURE',
        )
      }
      if (!response.ok) throw await responseError(response, errorProfile)
      let body: OpenAIResponse
      try {
        const decoded = await decodeResponse(response.body)
        if (!decoded || typeof decoded !== 'object') throw new Error()
        body = decoded as OpenAIResponse
      } catch (error) {
        if (signal.aborted) throw new ProviderError('PROVIDER_TIMEOUT')
        if (error instanceof ProviderError) throw error
        throw new ProviderError('INVALID_STRUCTURED_OUTPUT')
      }
      const usage = reportedUsage({
        inputTokens:
          typeof body.usage?.prompt_tokens === 'number'
            ? body.usage.prompt_tokens
            : undefined,
        outputTokens:
          typeof body.usage?.completion_tokens === 'number'
            ? body.usage.completion_tokens
            : undefined,
        reasoningTokens:
          body.usage?.completion_tokens_details?.reasoning_tokens,
      })
      const choice = body.choices?.[0]
      const finish = choice?.finish_reason
      const toolCalls = choice?.message?.tool_calls
      if (
        choice?.message?.refusal ||
        finish === 'content_filter' ||
        finish === 'tool_calls' ||
        finish === 'function_call' ||
        (toolCalls != null &&
          (!Array.isArray(toolCalls) || toolCalls.length > 0))
      ) {
        throw new ProviderError(
          'PROVIDER_REJECTION',
          undefined,
          usage,
          choice?.message?.refusal
            ? 'refusal'
            : finish === 'content_filter'
              ? 'content_filter'
              : 'tool_calls',
        )
      }
      if (typeof choice?.message?.content !== 'string') {
        throw new ProviderError('INVALID_STRUCTURED_OUTPUT', undefined, usage)
      }
      return {
        text: choice.message.content,
        finishReason:
          finish === 'stop' || finish === 'length'
            ? finish
            : finish == null
              ? undefined
              : 'other',
        usage,
      }
    },
  }
}

interface OpenAIResponse {
  choices?: {
    message?: { content?: unknown; refusal?: unknown; tool_calls?: unknown }
    finish_reason?: unknown
  }[]
  usage?: {
    prompt_tokens?: unknown
    completion_tokens?: unknown
    completion_tokens_details?: { reasoning_tokens?: number }
  }
}
