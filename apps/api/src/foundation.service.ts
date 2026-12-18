import { Injectable, Logger } from '@nestjs/common'
import type { OnApplicationShutdown } from '@nestjs/common'
import { Queue } from 'bullmq'
import { Redis } from 'ioredis'
import { smokeJob, type SmokePayload } from '@gatekeeper/contracts'
import { createDatabase, databaseReady } from '@gatekeeper/database'
import { readApiEnvironment } from '@gatekeeper/shared'

@Injectable()
export class FoundationService implements OnApplicationShutdown {
  private readonly logger = new Logger(FoundationService.name)
  private readonly env = readApiEnvironment()
  readonly database = createDatabase(this.env.DATABASE_URL)
  private readonly redis = new Redis(this.env.REDIS_URL, {
    connectTimeout: 2000,
    commandTimeout: 2000,
    enableOfflineQueue: false,
    maxRetriesPerRequest: 1,
  })
  private readonly queue = new Queue<SmokePayload>(smokeJob.queue, {
    connection: this.redis,
  })

  constructor() {
    this.redis.on('error', () =>
      this.logger.warn('Redis connection unavailable'),
    )
    this.queue.on('error', () => this.logger.warn('Smoke queue unavailable'))
  }

  async readiness() {
    const [database, redis] = await Promise.all([
      databaseReady(this.database),
      this.redis.ping().then(
        (status) => status === 'PONG',
        () => false,
      ),
    ])
    return {
      status: database && redis ? 'ready' : 'unavailable',
      checks: { database, redis },
    } as const
  }

  async enqueue(outcome: 'success' | 'retry' | 'failure') {
    const record = await this.database.processingJob.create({
      data: { kind: 'INFRASTRUCTURE_SMOKE', status: 'QUEUED' },
    })
    try {
      await this.queue.add(
        smokeJob.name,
        {
          failBeforeAttempt: {
            success: 0,
            retry: 1,
            failure: smokeJob.attempts,
          }[outcome],
        },
        {
          jobId: record.id,
          attempts: smokeJob.attempts,
          backoff: { type: 'exponential', delay: 300, jitter: 0.25 },
          removeOnComplete: { count: 1000 },
          removeOnFail: { count: 1000 },
        },
      )
    } catch {
      await this.database.processingJob.updateMany({
        where: { id: record.id, status: 'QUEUED', attemptsMade: 0 },
        data: {
          status: 'FAILED',
          errorCode: 'QUEUE_SUBMISSION_FAILED',
          finishedAt: new Date(),
        },
      })
      throw new Error('Queue submission failed')
    }
    return record.id
  }

  async onApplicationShutdown() {
    await this.queue.close()
    this.redis.disconnect()
    await this.database.$disconnect()
  }
}
