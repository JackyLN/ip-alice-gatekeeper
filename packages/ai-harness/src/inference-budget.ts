import { setTimeout as wait } from 'node:timers/promises'
import { ProviderError, reportedUsage } from './provider.js'
import type { ModelPricing, ModelUsage } from './provider.js'

export interface ProviderRunLimits {
  pricing: ModelPricing
  concurrency: number
  requestsPerMinute: number
  tokensPerMinute: number
  rateInputEstimate?: (monetaryInputEstimate: number) => number
}

const toNanodollars = (usd: number) => Math.round(usd * 1e9)
const toUsd = (nano: number) => nano / 1e9

export function createInferenceBudget(
  ceilingUsd: number,
  limits: Readonly<Record<string, ProviderRunLimits>>,
) {
  const ceiling = toNanodollars(ceilingUsd)
  if (!Number.isSafeInteger(ceiling) || ceiling <= 0)
    throw new Error('Invalid inference spending ceiling')
  const lanes = new Map(
    Object.entries(limits).map(([name, limit]) => {
      const { pricing, concurrency, requestsPerMinute, tokensPerMinute } = limit
      if (
        ![concurrency, requestsPerMinute, tokensPerMinute].every(
          (n) => Number.isSafeInteger(n) && n > 0,
        ) ||
        ![pricing.inputUsdPerMillion, pricing.outputUsdPerMillion].every(
          (n) => Number.isFinite(n) && n > 0,
        )
      ) {
        throw new Error('Invalid provider rate limits or pricing')
      }
      const lane = {
        ...limit,
        usd: {
          in: Math.ceil(pricing.inputUsdPerMillion * 1000),
          out: Math.ceil(pricing.outputUsdPerMillion * 1000),
        },
        active: 0,
        starts: [] as { at: number; tokens: number }[],
        reserved: 0,
        usagePriced: 0,
        unknown: 0,
        missingUsage: 0,
        requests: 0,
      }
      return [name, lane] as const
    }),
  )
  let halted = false
  const used = () =>
    [...lanes.values()].reduce(
      (sum, lane) => sum + lane.reserved + lane.usagePriced + lane.unknown,
      0,
    )

  async function reserve({
    provider,
    inputTokenEstimate,
    maxOutputTokens,
    signal,
  }: {
    provider: string
    inputTokenEstimate: number
    maxOutputTokens: number
    signal: AbortSignal
  }) {
    const lane = lanes.get(provider)
    if (!lane) throw new Error('No run budget configured for provider')
    const rateInput =
      lane.rateInputEstimate?.(inputTokenEstimate) ?? inputTokenEstimate
    const tokens = rateInput + maxOutputTokens
    const amount =
      inputTokenEstimate * lane.usd.in + maxOutputTokens * lane.usd.out
    if (
      ![inputTokenEstimate, rateInput, maxOutputTokens, tokens, amount].every(
        (n) => Number.isSafeInteger(n) && n > 0,
      ) ||
      tokens > lane.tokensPerMinute
    ) {
      throw new ProviderError('RATE_CAPACITY_EXCEEDED')
    }
    const queuedAt = performance.now()
    const entry = { at: 0, tokens }
    for (;;) {
      signal.throwIfAborted()
      const now = performance.now()
      lane.starts = lane.starts.filter(({ at }) => now - at < 60_000)
      if (halted || used() + amount > ceiling) {
        halted = true
        throw new ProviderError('BUDGET_EXHAUSTED')
      }
      const liveTokens = lane.starts.reduce(
        (sum, start) => sum + start.tokens,
        0,
      )
      if (
        lane.active < lane.concurrency &&
        lane.starts.length < lane.requestsPerMinute &&
        liveTokens + tokens <= lane.tokensPerMinute
      ) {
        entry.at = now
        lane.starts.push(entry)
        lane.active++
        lane.requests++
        lane.reserved += amount
        break
      }
      const delay =
        lane.active >= lane.concurrency
          ? 25
          : Math.max(1, Math.ceil(lane.starts[0]!.at + 60_000 - now))
      if (now - queuedAt + delay >= 120_000)
        throw new ProviderError('RATE_CAPACITY_EXCEEDED')
      await wait(delay, undefined, { signal })
    }

    let released = false
    return (rawUsage?: ModelUsage) => {
      if (released) return
      released = true
      lane.active--
      lane.reserved -= amount
      const usage = reportedUsage(rawUsage)
      if (
        usage?.inputTokens === undefined ||
        usage.outputTokens === undefined
      ) {
        const input = Math.max(inputTokenEstimate, usage?.inputTokens ?? 0)
        const output = Math.max(maxOutputTokens, usage?.outputTokens ?? 0)
        lane.unknown += input * lane.usd.in + output * lane.usd.out
        lane.missingUsage++
      } else {
        // Keep the requested output allowance and prompt framing margin for the rate window.
        entry.tokens =
          usage.inputTokens +
          512 +
          Math.max(maxOutputTokens, usage.outputTokens)
        // Completion totals include any reported reasoning-token breakdown.
        lane.usagePriced +=
          usage.inputTokens * lane.usd.in + usage.outputTokens * lane.usd.out
      }
      if (used() >= ceiling) halted = true
    }
  }

  return {
    reserve,
    snapshot: () => ({
      ceilingUsd: toUsd(ceiling),
      accountedUsd: toUsd(used()),
      halted,
      providers: Object.fromEntries(
        [...lanes].map(([name, lane]) => [
          name,
          {
            requests: lane.requests,
            usagePricedUsd: toUsd(lane.usagePriced),
            inFlightReservedUsd: toUsd(lane.reserved),
            unknownUsageReservedUsd: toUsd(lane.unknown),
            missingUsageRequests: lane.missingUsage,
          },
        ]),
      ),
    }),
  }
}
