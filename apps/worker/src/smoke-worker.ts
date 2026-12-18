import { createServer, type Server } from 'node:http'
import { Injectable, Logger } from '@nestjs/common'
import type {
  OnApplicationBootstrap,
  BeforeApplicationShutdown,
} from '@nestjs/common'
import { Worker, type Job } from 'bullmq'
import { Redis } from 'ioredis'
import { smokeJob, type SmokePayload } from '@gatekeeper/contracts'
import { createDatabase, databaseReady } from '@gatekeeper/database'
import { readWorkerEnvironment } from '@gatekeeper/shared'

@Injectable()
export class SmokeWorker
  implements OnApplicationBootstrap, BeforeApplicationShutdown
{
  private readonly logger = new Logger(SmokeWorker.name)
  private readonly env = readWorkerEnvironment()
  private readonly db = createDatabase(this.env.DATABASE_URL)
  private readonly redis = new Redis(this.env.REDIS_URL, {
    connectTimeout: 2000,
    maxRetriesPerRequest: null,
  })
  private readonly worker = new Worker<SmokePayload>(
    smokeJob.queue,
    (job) => this.process(job),
    {
      connection: this.redis,
      autorun: false,
    },
  )
  private server?: Server
  private stopping = false

  async onApplicationBootstrap() {
    this.redis.on('error', () =>
      this.logger.warn('Worker Redis connection unavailable'),
    )
    this.worker.on('error', () =>
      this.logger.warn('Smoke worker connection or processing error'),
    )
    await this.worker.waitUntilReady()
    this.worker
      .run()
      .catch(() => this.logger.error('Smoke worker stopped unexpectedly'))
    this.server = createServer(async (request, response) => {
      if (request.method !== 'GET' || request.url !== '/health') {
        response.writeHead(404).end()
        return
      }
      const healthy =
        !this.stopping &&
        this.worker.isRunning() &&
        this.redis.status === 'ready' &&
        (await databaseReady(this.db))
      response.writeHead(healthy ? 200 : 503).end()
    })
    this.server.listen(this.env.WORKER_HEALTH_PORT, '0.0.0.0')
  }

  async beforeApplicationShutdown() {
    this.stopping = true
    this.logger.log('Draining infrastructure worker')
    if (this.server) {
      const server = this.server
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
    await this.worker.close()
    this.redis.disconnect()
    await this.db.$disconnect()
    this.logger.log('Infrastructure worker stopped')
  }

  private async process(job: Job<SmokePayload>) {
    if (!job.id || job.name !== smokeJob.name)
      throw new Error('Invalid infrastructure job')
    const attempt = Math.min(job.attemptsMade + 1, smokeJob.attempts)
    const failed = attempt <= job.data.failBeforeAttempt
    const exhausted = failed && attempt >= (job.opts.attempts ?? 1)
    const status = exhausted ? 'FAILED' : failed ? 'QUEUED' : 'SUCCEEDED'

    const changed = await this.db.processingJob.updateMany({
      where: {
        id: job.id,
        kind: 'INFRASTRUCTURE_SMOKE',
        attemptsMade: { lt: attempt },
        status: { in: ['QUEUED', 'RUNNING'] },
      },
      data: {
        status,
        attemptsMade: attempt,
        errorCode: failed ? 'SMOKE_SIMULATED_FAILURE' : null,
        finishedAt: failed && !exhausted ? null : new Date(),
      },
    })
    if (!changed.count) {
      const saved = await this.db.processingJob.findUnique({
        where: { id: job.id, kind: 'INFRASTRUCTURE_SMOKE' },
      })
      if (saved?.status === 'SUCCEEDED') return { infrastructureCheck: true }
      if (!saved) throw new Error('Missing infrastructure job record')
    }
    if (failed || !changed.count)
      throw new Error('Infrastructure smoke failure')
    return { infrastructureCheck: true }
  }
}
