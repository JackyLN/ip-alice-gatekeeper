import reports from './evaluation-reports.json' with { type: 'json' }
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common'
import {
  backendZod,
  backfillSchema,
  batchSchema,
  jobsQuerySchema,
  submissionsQuerySchema,
  pageSchema,
  policyComparisonQuerySchema,
  policyDraftSchema,
  policyEditSchema,
  postingCreateSchema,
  postingQuerySchema,
  publicationSchema,
  submissionSchema,
  versionSchema,
} from '@gatekeeper/contracts'
import { workspaceEvaluationReportsSchema } from '@gatekeeper/contracts/evaluation-reports'
import { Access, AccessGuard, Actor, Identity } from './access.js'
import { BackendService } from './backend.service.js'
import { openApi } from './openapi.js'

function parse<T>(schema: backendZod.ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value)
  if (!parsed.success) {
    throw new BadRequestException({
      message: 'Invalid request',
      issues: parsed.error.issues.map(({ path, code }) => ({ path, code })),
    })
  }
  return parsed.data
}

@Controller('v1')
@UseGuards(AccessGuard)
export class BackendController {
  constructor(private readonly service: BackendService) {}

  @Get('me')
  identity(@Identity() identity: unknown) {
    return identity
  }

  @Get('execution')
  execution() {
    return this.service.executionProfile()
  }

  @Get('processing-jobs')
  jobs(@Query() query: unknown) {
    return this.service.jobs(parse(jobsQuerySchema, query))
  }

  @Get('submissions')
  submissions(@Query() query: unknown) {
    return this.service.submissions(parse(submissionsQuerySchema, query))
  }

  @Get('openapi.json')
  openApi() {
    return openApi
  }

  @Get('postings')
  postings(@Query() query: unknown) {
    return this.service.postings(parse(postingQuerySchema, query))
  }

  @Get('postings/:id')
  posting(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.posting(id)
  }

  @Get('postings/:id/revisions/:revisionId')
  revision(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('revisionId', ParseUUIDPipe) revisionId: string,
  ) {
    return this.service.postingRevision(id, revisionId)
  }

  @Post('postings')
  @Access('analyst')
  createPosting(@Body() body: unknown) {
    const { sourceId, fields } = parse(postingCreateSchema, body)
    return this.service.createPosting(sourceId, fields)
  }

  @Post('postings/:id/classifications')
  @Access('analyst')
  @HttpCode(202)
  submit(
    @Param('id', ParseUUIDPipe) id: string,
    @Actor() actor: string,
    @Body() body: unknown,
  ) {
    return this.service.submit(actor, 'LIVE', {
      ...parse(submissionSchema, body),
      postingIds: [id],
    })
  }

  @Post('classifications/batch')
  @Access('analyst')
  @HttpCode(202)
  batch(@Actor() actor: string, @Body() body: unknown) {
    return this.service.submit(actor, 'BATCH', parse(batchSchema, body))
  }

  @Post('backfills')
  @Access('publisher')
  @HttpCode(202)
  backfill(@Actor() actor: string, @Body() body: unknown) {
    return this.service.submit(actor, 'BACKFILL', parse(backfillSchema, body))
  }

  @Get('submissions/:id')
  submission(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.submission(id)
  }

  @Get('classifications/:id')
  job(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.job(id)
  }

  @Get('postings/:id/classifications/current')
  async current(@Param('id', ParseUUIDPipe) id: string) {
    return { result: await this.service.currentResult(id) }
  }

  @Get('postings/:id/classifications')
  history(@Param('id', ParseUUIDPipe) id: string, @Query() query: unknown) {
    return this.service.history(id, parse(pageSchema, query))
  }

  @Get('policies')
  policies(@Query() query: unknown) {
    return this.service.policies(parse(pageSchema, query))
  }

  @Get('policies/:slug/versions')
  versions(@Param('slug') slug: string, @Query() query: unknown) {
    return this.service.versions(
      parse(versionSchema, slug),
      parse(pageSchema, query),
    )
  }

  @Get('policies/:slug/versions/:version')
  version(@Param('slug') slug: string, @Param('version') version: string) {
    return this.service.version(
      parse(versionSchema, slug),
      parse(versionSchema, version),
    )
  }

  @Get('policies/:slug/compare')
  async compare(@Param('slug') slug: string, @Query() query: unknown) {
    const policySlug = parse(versionSchema, slug)
    const { from, to } = parse(policyComparisonQuerySchema, query)
    const [left, right] = await Promise.all([
      this.service.version(policySlug, from),
      this.service.version(policySlug, to),
    ])
    return { from: left, to: right }
  }

  @Post('policies/:slug/versions')
  @Access('editor')
  createDraft(@Param('slug') slug: string, @Body() body: unknown) {
    const { version, ...content } = parse(policyDraftSchema, body)
    return this.service.createDraft(
      parse(versionSchema, slug),
      version,
      content,
    )
  }

  @Patch('policies/:slug/versions/:version')
  @Access('editor')
  editDraft(
    @Param('slug') slug: string,
    @Param('version') version: string,
    @Body() body: unknown,
  ) {
    const { draftRevision, ...content } = parse(policyEditSchema, body)
    return this.service.editDraft(
      parse(versionSchema, slug),
      parse(versionSchema, version),
      draftRevision,
      content,
    )
  }

  @Post('policies/:slug/versions/:version/publish')
  @Access('publisher')
  @HttpCode(200)
  publish(
    @Param('slug') slug: string,
    @Param('version') version: string,
    @Actor() actor: string,
    @Body() body: unknown,
  ) {
    return this.service.publish(
      parse(versionSchema, slug),
      parse(versionSchema, version),
      parse(publicationSchema, body).draftRevision,
      actor,
    )
  }

  @Get('operations')
  @Access('analyst')
  operations() {
    return this.service.operations()
  }

  @Get('evaluation-reports')
  @Access('analyst')
  reports() {
    return workspaceEvaluationReportsSchema.parse(reports)
  }

  @Get('evaluations')
  @Access('analyst')
  evaluations(@Query() query: unknown) {
    return this.service.evaluations(parse(pageSchema, query))
  }
}
