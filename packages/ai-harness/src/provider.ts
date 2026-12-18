export type ProviderErrorCode =
  | 'TRANSPORT_FAILURE'
  | 'PROVIDER_TIMEOUT'
  | 'PROVIDER_RATE_LIMIT'
  | 'PROVIDER_REJECTION'
  | 'INVALID_STRUCTURED_OUTPUT'
  | 'BUDGET_EXHAUSTED'
  | 'RATE_CAPACITY_EXCEEDED'

export class ProviderError extends Error {
  constructor(
    readonly code: ProviderErrorCode,
    readonly retryAfterMs?: number,
    readonly usage?: ModelUsage,
    readonly finishReason?: ModelResponse['finishReason'],
  ) {
    super(code)
    this.name = 'ProviderError'
  }
}

export interface ModelUsage {
  inputTokens?: number
  outputTokens?: number
  reasoningTokens?: number
}

export interface ModelPricing {
  inputUsdPerMillion: number
  outputUsdPerMillion: number
  source: string
  asOf: string
}

export interface ModelProvider {
  readonly identity: { provider: string; model: string }
  readonly capabilities: {
    structuredOutput: 'json-schema' | 'json-object'
    maxInputTokens?: number
    maxOutputTokens: number
  }
  readonly pricing?: ModelPricing
  generate(request: ModelRequest): Promise<ModelResponse>
}

export interface ModelRequest {
  readonly messages: readonly {
    role: 'system' | 'user'
    content: string
  }[]
  readonly outputSchema: Readonly<Record<string, unknown>>
  readonly maxOutputTokens: number
  readonly timeoutMs: number
  readonly signal: AbortSignal
}

export interface ModelResponse {
  text: string
  usage?: ModelUsage
  finishReason?:
    | 'stop'
    | 'length'
    | 'content_filter'
    | 'refusal'
    | 'tool_calls'
    | 'other'
}

export function reportedUsage(usage?: ModelUsage): ModelUsage | undefined {
  const isCount = (value?: number): value is number =>
    typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
  const result: ModelUsage = {}
  if (isCount(usage?.inputTokens)) result.inputTokens = usage.inputTokens
  if (isCount(usage?.outputTokens)) result.outputTokens = usage.outputTokens
  if (isCount(usage?.reasoningTokens))
    result.reasoningTokens = usage.reasoningTokens
  return Object.keys(result).length ? result : undefined
}
