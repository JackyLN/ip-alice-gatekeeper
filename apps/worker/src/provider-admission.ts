import { setTimeout as wait } from 'node:timers/promises'
import { ProviderError } from '@gatekeeper/ai-harness'
import type {
  LabelingAgentOptions,
  ProviderRunLimits,
} from '@gatekeeper/ai-harness'
import type { PrismaClient } from '@gatekeeper/database'

type Vendor = 'openai' | 'groq'
type Limit = Pick<
  ProviderRunLimits,
  'requestsPerMinute' | 'tokensPerMinute' | 'concurrency'
> & { ceilingNano: bigint }

function integer(name: string, fallback: number, max: number) {
  const value = Number(process.env[name] ?? fallback)
  if (!Number.isSafeInteger(value) || value < 1 || value > max)
    throw new Error(`Invalid ${name}`)
  return value
}

export function providerAdmission(db: PrismaClient) {
  const budgetId = process.env.CLASSIFICATION_BUDGET_ID
  if (!budgetId || !/^[a-zA-Z0-9_.-]{1,64}$/u.test(budgetId))
    throw new Error('Set CLASSIFICATION_BUDGET_ID for live worker admission')

  const readLimit = (provider: Vendor): Limit => {
    const prefix = provider.toUpperCase()
    const usd = Number(process.env[`CLASSIFICATION_${prefix}_CEILING_USD`] ?? 0)
    const nano = Math.floor(usd * 1e9)
    if (!Number.isSafeInteger(nano) || nano < 0)
      throw new Error(`Invalid CLASSIFICATION_${prefix}_CEILING_USD`)
    return {
      ceilingNano: BigInt(nano),
      concurrency: integer(`${prefix}_CONCURRENCY`, 2, 20),
      requestsPerMinute: integer(`${prefix}_REQUESTS_PER_MINUTE`, 8, 10_000),
      tokensPerMinute: integer(
        `${prefix}_TOKENS_PER_MINUTE`,
        24_000,
        100_000_000,
      ),
    }
  }
  const limits = { openai: readLimit('openai'), groq: readLimit('groq') }

  return (
      pricing: Record<string, ProviderRunLimits['pricing']>,
      background: boolean,
      maximumHoldMs: number,
    ): NonNullable<LabelingAgentOptions['reserve']> =>
    async ({ provider, inputTokenEstimate, maxOutputTokens, signal }) => {
      if (provider !== 'openai' && provider !== 'groq')
        throw new ProviderError('PROVIDER_REJECTION')
      const price = pricing[provider]
      if (!price) throw new ProviderError('PROVIDER_REJECTION')
      const limit = limits[provider]
      const tokens = inputTokenEstimate + maxOutputTokens
      const nano = BigInt(
        inputTokenEstimate * Math.ceil(price.inputUsdPerMillion * 1000) +
          maxOutputTokens * Math.ceil(price.outputUsdPerMillion * 1000),
      )
      const backgroundTokens = Math.floor(limit.tokensPerMinute / 2)
      const backgroundRequests = Math.floor(limit.requestsPerMinute / 2)
      if (nano > limit.ceilingNano) throw new ProviderError('BUDGET_EXHAUSTED')
      if (
        tokens > limit.tokensPerMinute ||
        (background && (tokens > backgroundTokens || !backgroundRequests))
      )
        throw new ProviderError('RATE_CAPACITY_EXCEEDED')

      for (;;) {
        signal.throwIfAborted()
        const reservation = await db.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${`inference:${provider}`}, 0))`
          signal.throwIfAborted()
          const [time] = await tx.$queryRaw<
            { now: Date }[]
          >`SELECT clock_timestamp() AS now`
          const now = time!.now
          const spent = await tx.providerReservation.aggregate({
            where: { provider, budgetId },
            _sum: { reservedNano: true },
          })
          if ((spent._sum.reservedNano ?? 0n) + nano > limit.ceilingNano)
            throw new ProviderError('BUDGET_EXHAUSTED')
          const recent = {
            provider,
            startedAt: { gt: new Date(now.getTime() - 60_000) },
          }
          const active = { provider, releasedAt: null, expiresAt: { gt: now } }
          const [window, backgroundWindow, concurrency, backgroundConcurrency] =
            await Promise.all([
              tx.providerReservation.aggregate({
                where: recent,
                _count: true,
                _sum: { tokens: true },
              }),
              tx.providerReservation.aggregate({
                where: { ...recent, background: true },
                _count: true,
                _sum: { tokens: true },
              }),
              tx.providerReservation.count({ where: active }),
              tx.providerReservation.count({
                where: { ...active, background: true },
              }),
            ])
          if (
            window._count >= limit.requestsPerMinute ||
            (window._sum.tokens ?? 0) + tokens > limit.tokensPerMinute ||
            concurrency >= limit.concurrency
          )
            return undefined
          if (
            background &&
            (backgroundWindow._count >= backgroundRequests ||
              (backgroundWindow._sum.tokens ?? 0) + tokens > backgroundTokens ||
              backgroundConcurrency >= Math.max(1, limit.concurrency - 1))
          )
            return undefined
          if (
            background &&
            limit.concurrency === 1 &&
            (await tx.processingJob.findFirst({
              where: {
                workload: 'LIVE',
                status: { in: ['PENDING', 'QUEUED', 'RUNNING'] },
              },
              select: { id: true },
            }))
          )
            return undefined
          return tx.providerReservation.create({
            data: {
              provider,
              budgetId,
              background,
              tokens,
              reservedNano: nano,
              startedAt: now,
              expiresAt: new Date(now.getTime() + maximumHoldMs),
            },
            select: { id: true },
          })
        })
        if (reservation) {
          return (usage) => {
            // Unknown or partial usage keeps the concurrency slot until the reservation expires.
            if (
              usage?.inputTokens === undefined ||
              usage.outputTokens === undefined
            )
              return
            // The spending and rate allowances remain reserved even with reported usage.
            void db.providerReservation
              .update({
                where: { id: reservation.id },
                data: { releasedAt: new Date() },
              })
              .catch(() => undefined)
          }
        }
        await wait(500, undefined, { signal })
      }
    }
}
