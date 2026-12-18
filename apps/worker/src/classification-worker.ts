import { randomUUID } from 'node:crypto'
import { Injectable, Logger } from '@nestjs/common'
import type {
  BeforeApplicationShutdown,
  OnApplicationBootstrap,
} from '@nestjs/common'
import { Queue, Worker } from 'bullmq'
import { Redis } from 'ioredis'
import { workerExecutionSnapshot } from '@gatekeeper/ai-harness'
import type { LabelingOutcome } from '@gatekeeper/ai-harness'
import {
  classificationQueues,
  dispatchAttempts,
  postingFieldsSchema,
  readWorkerExecution,
  uuidSchema,
  workerSettingsSchema,
} from '@gatekeeper/contracts'
import {
  contentDigest,
  createDatabase,
  publishedSnapshot,
} from '@gatekeeper/database'
import type { Prisma } from '@gatekeeper/database'
import { readWorkerEnvironment } from '@gatekeeper/shared'
import {
  classify,
  liveDeadlineMs,
  mockDeadlineMs,
} from './classification-agent.js'
import { providerAdmission } from './provider-admission.js'

const lanes = [
  {
    name: classificationQueues[0],
    workload: 'LIVE',
    capacity: 16,
    concurrency: 2,
  },
  {
    name: classificationQueues[1],
    workload: 'BATCH',
    capacity: 4,
    concurrency: 1,
  },
  {
    name: classificationQueues[2],
    workload: 'BACKFILL',
    capacity: 4,
    concurrency: 1,
  },
] as const
type Lane = (typeof lanes)[number]
const retryable = new Set([
  'PROVIDER_TIMEOUT',
  'TRANSPORT_FAILURE',
  'PROVIDER_RATE_LIMIT',
  'DEADLINE_EXCEEDED',
])
const dispatchable = ['PENDING', 'QUEUED', 'RETRYING'] as const
const jobName = 'classify-posting'
const redisDispatchTimeout = 2500
const tickMs = 1000

@Injectable()
export class ClassificationWorker
  implements OnApplicationBootstrap, BeforeApplicationShutdown
{
  private readonly logger = new Logger(ClassificationWorker.name)
  private readonly env = readWorkerEnvironment()
  private readonly db = createDatabase(this.env.DATABASE_URL)
  private readonly mode = readWorkerExecution().mode
  private readonly admission =
    this.mode === 'live' ? providerAdmission(this.db) : undefined
  private readonly redis = new Redis(this.env.REDIS_URL, {
    connectTimeout: 2000,
    maxRetriesPerRequest: null,
  })
  private readonly dispatcher = new Redis(this.env.REDIS_URL, {
    connectTimeout: 2000,
    commandTimeout: redisDispatchTimeout,
    enableOfflineQueue: false,
    maxRetriesPerRequest: 0,
  })
  private readonly queues = lanes.map(
    (lane) => new Queue(lane.name, { connection: this.dispatcher }),
  )
  private readonly workers = lanes.map(
    (lane) =>
      new Worker(lane.name, (job) => this.process(lane, job.name, job.id), {
        connection: this.redis,
        concurrency: lane.concurrency,
        autorun: false,
        stalledInterval: 5000,
        lockDuration: this.mode === 'mock' ? 8000 : 30_000,
      }),
  )
  private timer?: NodeJS.Timeout
  private reconciliation?: Promise<void>

  async onApplicationBootstrap() {
    for (const conn of [this.redis, this.dispatcher]) {
      conn.on('error', () =>
        this.logger.warn('Classification Redis connection unavailable'),
      )
    }
    for (const queue of this.queues)
      queue.on('error', () =>
        this.logger.warn('Classification dispatch unavailable'),
      )
    for (const worker of this.workers)
      worker.on('error', () =>
        this.logger.warn('Classification worker operation interrupted'),
      )
    await Promise.all(this.workers.map((worker) => worker.waitUntilReady()))
    for (const worker of this.workers)
      void worker
        .run()
        .catch(() => this.logger.error('Classification worker stopped'))
    this.timer = setInterval(() => {
      this.reconciliation ??= this.reconcile()
        .catch(() =>
          this.logger.warn('Classification reconciliation will retry'),
        )
        .finally(() => {
          this.reconciliation = undefined
        })
    }, tickMs)
  }

  async beforeApplicationShutdown() {
    clearInterval(this.timer)
    await this.reconciliation
    await Promise.all(this.workers.map((worker) => worker.close()))
    await Promise.all(this.queues.map((queue) => queue.close()))
    this.redis.disconnect()
    this.dispatcher.disconnect()
    await this.db.$disconnect()
  }

  private async recoverExpired(now: Date) {
    const expired = await this.db.processingJob.findMany({
      where: {
        kind: 'CLASSIFICATION',
        workload: { not: null },
        status: 'RUNNING',
        leaseUntil: { lt: now },
      },
      select: { id: true, attemptsMade: true, leaseToken: true },
      orderBy: { leaseUntil: 'asc' },
      take: 50,
    })
    for (const job of expired) {
      await this.db.$transaction(async (tx) => {
        const exhausted = job.attemptsMade >= dispatchAttempts
        const changed = await tx.processingJob.updateMany({
          where: {
            id: job.id,
            status: 'RUNNING',
            leaseToken: job.leaseToken,
            leaseUntil: { lt: now },
          },
          data: {
            status: exhausted ? 'FAILED' : 'RETRYING',
            nextDispatchAt: now,
            errorCode: 'WORKER_LEASE_EXPIRED',
            finishedAt: exhausted ? now : null,
            leaseToken: null,
            leaseUntil: null,
          },
        })
        if (changed.count)
          await tx.classificationAttempt.updateMany({
            where: {
              jobId: job.id,
              number: job.attemptsMade,
              finishedAt: null,
            },
            data: { finishedAt: now, errorCode: 'WORKER_LEASE_EXPIRED' },
          })
      })
    }
  }

  private async reconcile() {
    const now = new Date()
    await this.recoverExpired(now)
    const outcomes = await Promise.allSettled(
      lanes.map((lane, index) => this.dispatch(lane, this.queues[index]!, now)),
    )
    if (outcomes.some(({ status }) => status === 'rejected'))
      throw new Error('Classification dispatch interrupted')
  }

  private async dispatch(lane: Lane, queue: Queue, now: Date) {
    if (this.dispatcher.status !== 'ready') return
    const queued = await queue.getWaitingCount()
    if (queued >= lane.capacity) return
    const jobs = await this.db.processingJob.findMany({
      where: {
        workload: lane.workload,
        kind: 'CLASSIFICATION',
        status: { in: [...dispatchable] },
        nextDispatchAt: { lte: now },
      },
      orderBy: [{ nextDispatchAt: 'asc' }, { id: 'asc' }],
      take: lane.capacity - queued,
      select: { id: true },
    })
    for (const { id } of jobs) {
      const changed = await this.db.processingJob.updateMany({
        where: {
          id,
          workload: lane.workload,
          status: { in: [...dispatchable] },
          nextDispatchAt: { lte: now },
        },
        data: { status: 'QUEUED', nextDispatchAt: new Date(Date.now() + 5000) },
      })
      if (changed.count)
        await queue.add(
          jobName,
          {},
          { jobId: id, removeOnComplete: true, removeOnFail: true },
        )
    }
  }

  private async process(lane: Lane, name: string, id: string | undefined) {
    if (name !== jobName || !uuidSchema.safeParse(id).success || !id) return
    const token = randomUUID()
    const now = new Date()
    const leaseMs =
      this.mode === 'live' ? liveDeadlineMs + 20_000 : mockDeadlineMs + 5000
    const claim = await this.db.$transaction(async (tx) => {
      const row = await tx.processingJob.updateManyAndReturn({
        where: {
          id,
          workload: lane.workload,
          kind: 'CLASSIFICATION',
          status: 'QUEUED',
          attemptsMade: { lt: dispatchAttempts },
        },
        data: {
          status: 'RUNNING',
          leaseToken: token,
          leaseUntil: new Date(now.getTime() + leaseMs),
          attemptsMade: { increment: 1 },
          errorCode: null,
        },
        select: { attemptsMade: true },
      })
      const claimed = row[0]
      if (!claimed) return
      await tx.classificationAttempt.create({
        data: { jobId: id, number: claimed.attemptsMade, startedAt: now },
      })
      return claimed
    })
    if (!claim) return
    const job = await this.db.processingJob.findUniqueOrThrow({
      where: { id },
      include: {
        revision: true,
        configuration: true,
        policyVersion: {
          include: { sections: { orderBy: { position: 'asc' } } },
        },
      },
    })

    let outcome: LabelingOutcome | undefined
    let errorCode: string | undefined
    const settings = workerSettingsSchema.safeParse(job.configuration?.settings)
    if (
      !settings.success ||
      !job.revision ||
      !job.policyVersion ||
      !job.configuration
    ) {
      errorCode = 'INVALID_JOB_CONFIGURATION'
    } else if (settings.data.execution.mode !== this.mode) {
      errorCode = 'WORKER_MODE_MISMATCH'
    } else if (
      contentDigest(workerExecutionSnapshot(settings.data.execution)) !==
      job.configuration.fingerprint
    ) {
      errorCode = 'WORKER_PROFILE_MISMATCH'
    } else {
      try {
        outcome = await classify(
          settings.data.execution,
          {
            jobId: job.revision.postingId,
            fields: postingFieldsSchema.parse(job.revision.fields),
          },
          publishedSnapshot(job.policyVersion),
          claim.attemptsMade,
          lane.workload !== 'LIVE',
          this.admission,
        )
      } catch {
        errorCode = 'CLASSIFICATION_CONFIGURATION_ERROR'
      }
    }
    const finishedAt = new Date()
    const attempts = outcome?.trace.attempts
    const finalError =
      outcome?.state === 'failed'
        ? (attempts?.at(-1)?.error ?? outcome.code)
        : errorCode
    const canRetry =
      finalError !== undefined &&
      retryable.has(finalError) &&
      claim.attemptsMade < dispatchAttempts
    const status =
      outcome?.state === 'classified'
        ? 'SUCCEEDED'
        : canRetry
          ? 'RETRYING'
          : 'FAILED'
    const total = (key: 'inputTokens' | 'outputTokens') =>
      attempts?.length &&
      attempts.every(({ usage }) => usage[key] !== undefined)
        ? attempts.reduce((sum, { usage }) => sum + usage[key]!, 0)
        : undefined
    const cost =
      attempts?.length &&
      attempts.every(({ cost }) => cost.status === 'estimated')
        ? attempts.reduce(
            (sum, { cost }) =>
              sum + (cost.status === 'estimated' ? cost.usd : 0),
            0,
          )
        : undefined
    await this.db.$transaction(async (tx) => {
      const changed = await tx.processingJob.updateMany({
        where: { id, status: 'RUNNING', leaseToken: token },
        data: {
          status,
          errorCode: finalError ?? null,
          finishedAt: canRetry ? null : finishedAt,
          nextDispatchAt: new Date(
            finishedAt.getTime() +
              Math.min(30_000, 1000 * 2 ** claim.attemptsMade),
          ),
          leaseToken: null,
          leaseUntil: null,
        },
      })
      if (!changed.count) return
      await tx.classificationAttempt.update({
        where: { jobId_number: { jobId: id, number: claim.attemptsMade } },
        data: {
          finishedAt,
          errorCode: finalError ?? null,
          latencyMs: outcome?.trace.latencyMs,
          inputTokens: total('inputTokens'),
          outputTokens: total('outputTokens'),
          costUsd: cost,
          trace:
            outcome &&
            (JSON.parse(
              JSON.stringify({
                ...outcome.trace,
                attempts,
                reasoningEffort: settings.success
                  ? {
                      openai: settings.data.execution.openaiEffort,
                      groq: settings.data.execution.groqEffort,
                    }
                  : undefined,
                finalFailure:
                  outcome.state === 'failed' ? outcome.code : undefined,
              }),
            ) as Prisma.InputJsonValue),
        },
      })
      if (outcome?.state === 'classified') {
        await tx.classificationResult.create({
          data: {
            jobId: id,
            postingRevisionId: job.postingRevisionId!,
            policyVersionId: job.policyVersionId!,
            configurationId: job.configurationId!,
            label: outcome.decision.label,
            policySections: outcome.decision.policy_sections,
            confidence: outcome.decision.confidence,
            rationale: outcome.decision.rationale,
            evidence: JSON.parse(
              JSON.stringify(outcome.evidence),
            ) as Prisma.InputJsonValue,
            output: outcome.decision,
          },
        })
      }
    })
  }
}
