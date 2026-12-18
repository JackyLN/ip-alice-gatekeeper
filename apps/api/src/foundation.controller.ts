import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  ServiceUnavailableException,
} from '@nestjs/common'
import { smokeRequestSchema } from '@gatekeeper/contracts'
import { FoundationService } from './foundation.service.js'

@Controller()
export class FoundationController {
  constructor(private readonly service: FoundationService) {}

  @Get('health')
  health() {
    return { status: 'ok' }
  }

  @Get('ready')
  async ready() {
    const result = await this.service.readiness()
    if (result.status !== 'ready') throw new ServiceUnavailableException(result)
    return result
  }

  @Get('dataset/summary')
  async datasetSummary() {
    const db = this.service.database
    const [postings, revisions, imports] = await db.$transaction(
      [
        db.jobPosting.count(),
        db.postingRevision.count(),
        db.datasetImport.findMany({ orderBy: { importedAt: 'desc' } }),
      ],
      { isolationLevel: 'RepeatableRead' },
    )
    return { postings, revisions, imports }
  }

  @Get('policies/active')
  async activePolicy() {
    const policy = await this.service.database.policy.findUnique({
      where: { slug: 'recruitment-fraud' },
      select: {
        slug: true,
        activeVersion: {
          select: {
            version: true,
            title: true,
            description: true,
            contentHash: true,
            publishedAt: true,
            exceptions: true,
            sections: {
              orderBy: { position: 'asc' },
              select: { key: true, title: true, rule: true },
            },
          },
        },
      },
    })
    if (!policy?.activeVersion)
      throw new NotFoundException('Active policy unavailable')
    return { slug: policy.slug, ...policy.activeVersion }
  }

  @Post('internal/smoke/jobs')
  @HttpCode(202)
  async enqueue(@Body() body: unknown) {
    const input = smokeRequestSchema.safeParse(body)
    if (!input.success)
      throw new BadRequestException(
        'Expected outcome success, retry or failure',
      )
    try {
      const id = await this.service.enqueue(input.data.outcome)
      return { id, statusUrl: `/internal/smoke/jobs/${id}` }
    } catch {
      throw new ServiceUnavailableException('Unable to enqueue smoke job')
    }
  }

  @Get('internal/smoke/jobs/:id')
  async smokeStatus(@Param('id', ParseUUIDPipe) id: string) {
    const result = await this.service.database.processingJob.findUnique({
      where: { id, kind: 'INFRASTRUCTURE_SMOKE' },
      select: {
        id: true,
        kind: true,
        status: true,
        attemptsMade: true,
        errorCode: true,
        finishedAt: true,
      },
    })
    if (!result) throw new NotFoundException('Smoke job unavailable')
    return result
  }
}
