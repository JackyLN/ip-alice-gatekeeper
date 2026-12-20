import {
  BadRequestException,
  ConflictException,
  HttpException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common'
import {
  providerCatalog,
  workerExecutionSnapshot,
} from '@gatekeeper/ai-harness'
import { readWorkerExecution } from '@gatekeeper/contracts'
import { contentDigest, policyContent } from '@gatekeeper/database'
import type { Prisma } from '@gatekeeper/database'
import { FoundationService } from './foundation.service.js'

type Workload = 'LIVE' | 'BATCH' | 'BACKFILL'
type PostingFilter = {
  after?: string
  limit: number
  q?: string
  label?: string
  section?: string
  source?: string
  status?: string
  policyVersionId?: string
  sort: 'asc' | 'desc'
}
const policySelect = {
  id: true,
  version: true,
  title: true,
  state: true,
  draftRevision: true,
  contentHash: true,
  publishedBy: true,
  publishedAt: true,
} as const
const snapshotSelect = { id: true, version: true, contentHash: true } as const
const orderedSections = { orderBy: { position: 'asc' } } as const
const resultInclude = {
  policyVersion: { select: snapshotSelect },
  configuration: {
    select: {
      id: true,
      provider: true,
      model: true,
      prompt: true,
      settings: true,
    },
  },
} as const
const postingInclude = {
  revisions: { orderBy: { revision: 'desc' }, take: 1 },
} as const

const jobListSelect = {
  id: true,
  workload: true,
  status: true,
  postingRevisionId: true,
  policyVersionId: true,
  configurationId: true,
  attemptsMade: true,
  errorCode: true,
  createdAt: true,
  updatedAt: true,
  finishedAt: true,
  policyVersion: { select: snapshotSelect },
  configuration: resultInclude.configuration,
  revision: { select: { postingId: true } },
} as const
const submissionListSelect = {
  id: true,
  actor: true,
  workload: true,
  reason: true,
  policyVersionId: true,
  createdAt: true,
  policyVersion: { select: snapshotSelect },
} as const

function displayJob<T extends { revision: { postingId: string } | null }>({
  revision,
  ...job
}: T) {
  return { ...job, postingId: revision?.postingId }
}

function displayPosting<T extends { revisions: unknown[] }>({
  revisions,
  ...posting
}: T) {
  return { ...posting, revision: revisions[0] }
}

function page<T extends { id: string }>(rows: T[], limit: number) {
  const items = rows.slice(0, limit)
  return { items, next: rows.length > limit ? items.at(-1)!.id : null }
}

function describeVersion(
  row: Prisma.PolicyVersionGetPayload<{ include: { sections: true } }>,
) {
  const {
    id,
    version,
    state,
    contentHash,
    draftRevision,
    publishedBy,
    publishedAt,
  } = row
  return {
    id,
    version,
    state,
    contentHash,
    draftRevision,
    publishedBy,
    publishedAt,
    ...policyContent(row),
  }
}

async function lock(tx: Prisma.TransactionClient, key: string) {
  await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${key}, 0))`
}

@Injectable()
export class BackendService {
  private readonly execution = readWorkerExecution()
  private readonly settings = workerExecutionSnapshot(this.execution)
  private readonly fingerprint = contentDigest(this.settings)
  private readonly primary =
    this.execution.strategy === 'openai-only' ? 'openai' : 'groq'

  constructor(private readonly foundation: FoundationService) {}

  private get db() {
    return this.foundation.database
  }

  private activeVersion(db: Prisma.TransactionClient = this.db) {
    return db.policy.findUnique({
      where: { slug: 'recruitment-fraud' },
      select: { activeVersionId: true },
    })
  }

  async postings(filter: PostingFilter) {
    return this.db.$transaction(
      async (tx) => {
        // Static SQL with bound inputs. Latest revisions and active-policy results determine the filter.
        const activeId =
          filter.policyVersionId ??
          (await this.activeVersion(tx))?.activeVersionId
        const search = filter.q
          ?.replaceAll('\\', '\\\\')
          .replaceAll('%', '\\%')
          .replaceAll('_', '\\_')
        const query = search ? `%${search}%` : null
        const descending = filter.sort === 'desc'
        const rows = await tx.$queryRaw<
          {
            id: string
            decision: {
              label: string
              createdAt: string
              rationale: string
              policyVersion: string
              provider: string
              policySections: string[]
            } | null
            processing: { id: string; status: string } | null
          }[]
        >`
        SELECT p.id,
          CASE WHEN c.id IS NOT NULL THEN jsonb_build_object(
            'label', c.label, 'createdAt', to_char(c."createdAt", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
            'rationale', c.rationale, 'policyVersion', pv.version, 'provider', m.provider,
            'policySections', c."policySections"
          ) END AS decision,
          CASE WHEN j.id IS NOT NULL THEN jsonb_build_object('id', j.id, 'status', j.status) END AS processing
        FROM "JobPosting" p
        JOIN LATERAL (
          SELECT r.id, r.fields FROM "PostingRevision" r
          WHERE r."postingId" = p.id ORDER BY r.revision DESC LIMIT 1
        ) r ON true
        LEFT JOIN "ModelConfiguration" m ON m.fingerprint = ${this.fingerprint}
        LEFT JOIN "PolicyVersion" pv ON pv.id = ${activeId ?? null}
        LEFT JOIN "ClassificationResult" c ON c."postingRevisionId" = r.id AND c."policyVersionId" = pv.id AND c."configurationId" = m.id
        LEFT JOIN "ProcessingJob" j ON j."postingRevisionId" = r.id AND j."policyVersionId" = pv.id AND j."configurationId" = m.id
        WHERE (${filter.after ?? null}::text IS NULL OR
          CASE WHEN ${descending} THEN p.id < ${filter.after ?? null} ELSE p.id > ${filter.after ?? null} END)
          AND (${filter.source ?? null}::text IS NULL OR p.source = ${filter.source ?? null})
          AND (${query}::text IS NULL OR p."sourceId" ILIKE ${query}
            OR r.fields->>'title' ILIKE ${query} OR r.fields->>'description' ILIKE ${query})
          AND (${filter.label ?? null}::text IS NULL OR COALESCE(c.label::text, 'UNCLASSIFIED') = ${filter.label ?? null})
          AND (${filter.section ?? null}::text IS NULL OR c."policySections" @> ARRAY[${filter.section ?? null}::text])
          AND (${filter.status ?? null}::text IS NULL OR j.status::text = ${filter.status ?? null})
        ORDER BY CASE WHEN ${descending} THEN p.id END DESC, p.id ASC LIMIT ${filter.limit + 1}
      `
        const postings = await tx.jobPosting.findMany({
          where: { id: { in: rows.map(({ id }) => id) } },
          include: postingInclude,
        })
        const byId = new Map(postings.map((posting) => [posting.id, posting]))
        return page(
          rows.map(({ id, ...state }) => ({
            ...displayPosting(byId.get(id)!),
            ...state,
          })),
          filter.limit,
        )
      },
      { isolationLevel: 'RepeatableRead' },
    )
  }

  async posting(id: string) {
    const row = await this.db.jobPosting.findUnique({
      where: { id },
      include: postingInclude,
    })
    if (!row?.revisions.length)
      throw new NotFoundException('Posting unavailable')
    return displayPosting(row)
  }

  async postingRevision(id: string, revisionId: string) {
    const saved = await this.db.postingRevision.findUnique({
      where: { id: revisionId, postingId: id },
      include: { posting: true },
    })
    if (!saved) throw new NotFoundException('Posting revision unavailable')
    const {
      posting,
      id: pinnedId,
      fields,
      sourceHash,
      revision,
      createdAt,
    } = saved
    return {
      ...posting,
      revision: { id: pinnedId, fields, sourceHash, revision, createdAt },
    }
  }

  async createPosting(sourceId: string, fields: Prisma.InputJsonObject) {
    const source = 'manual'
    const sourceHash = contentDigest(fields)
    return this.db.$transaction(async (tx) => {
      await lock(tx, `posting:${source}:${sourceId}`)
      const exists = await tx.jobPosting.findUnique({
        where: { source_sourceId: { source, sourceId } },
        include: postingInclude,
      })
      if (exists) {
        if (exists.revisions[0]?.sourceHash !== sourceHash)
          throw new ConflictException('Source ID already exists')
        return displayPosting(exists)
      }
      return displayPosting(
        await tx.jobPosting.create({
          data: {
            source,
            sourceId,
            revisions: { create: { revision: 1, fields, sourceHash } },
          },
          include: postingInclude,
        }),
      )
    })
  }

  async submit(
    actor: string,
    workload: Workload,
    input: {
      key: string
      postingIds: string[]
      policyVersionId?: string
      reason?: string
      expectedMode?: 'mock' | 'live'
    },
  ) {
    const postingIds = [...input.postingIds].sort()
    const fingerprint = contentDigest({ ...input, postingIds, workload })
    return this.db.$transaction(async (tx) => {
      await lock(tx, `submission:${actor}`)
      const existing = await tx.classificationSubmission.findUnique({
        where: { actor_key: { actor, key: input.key } },
        include: { items: { select: { jobId: true } } },
      })
      if (existing) {
        if (existing.fingerprint !== fingerprint)
          throw new ConflictException('Idempotency key already used')
        return this.receipt(existing)
      }
      if (input.expectedMode && input.expectedMode !== this.execution.mode)
        throw new ConflictException(
          'Inference mode changed. Confirm the current mode before submitting.',
        )
      const [quota] = await tx.$queryRaw<{ count: number }[]>`
        SELECT COUNT(*)::int AS count FROM "SubmissionItem" item
        JOIN "ClassificationSubmission" submission ON submission.id = item."submissionId"
        WHERE submission.actor = ${actor} AND submission."createdAt" >= now() - interval '1 minute'
      `
      if ((quota?.count ?? 0) + postingIds.length > 120)
        throw new HttpException('Submission quota exceeded', 429)

      const policyVersionId =
        input.policyVersionId ?? (await this.activeVersion(tx))?.activeVersionId
      if (!policyVersionId)
        throw new ServiceUnavailableException('Active policy unavailable')
      const policy = await tx.policyVersion.findUnique({
        where: { id: policyVersionId, state: 'PUBLISHED' },
      })
      if (!policy)
        throw new NotFoundException('Published policy version unavailable')
      const revisions = await tx.jobPosting.findMany({
        where: { id: { in: postingIds } },
        include: postingInclude,
      })
      if (
        revisions.length !== postingIds.length ||
        revisions.some(({ revisions }) => !revisions.length)
      )
        throw new NotFoundException('One or more postings are unavailable')

      const provider = this.execution.mode === 'mock' ? 'mock' : this.primary
      const model =
        this.execution.mode === 'mock'
          ? 'deterministic-v1'
          : providerCatalog[this.primary].model
      await tx.modelConfiguration.createMany({
        data: {
          fingerprint: this.fingerprint,
          provider,
          model,
          prompt: this.execution.prompt,
          settings: this.settings,
        },
        skipDuplicates: true,
      })
      const configuration = await tx.modelConfiguration.findUniqueOrThrow({
        where: { fingerprint: this.fingerprint },
      })
      const ids = revisions.map(({ revisions }) => revisions[0]!.id).sort()
      await tx.processingJob.createMany({
        data: ids.map((postingRevisionId) => ({
          kind: 'CLASSIFICATION',
          workload,
          postingRevisionId,
          policyVersionId,
          configurationId: configuration.id,
        })),
        skipDuplicates: true,
      })
      const jobs = await tx.processingJob.findMany({
        where: {
          postingRevisionId: { in: ids },
          policyVersionId,
          configurationId: configuration.id,
        },
        select: { id: true },
      })
      if (workload === 'LIVE') {
        await tx.processingJob.updateMany({
          where: {
            id: { in: jobs.map(({ id }) => id) },
            workload: { not: 'LIVE' },
            status: { in: ['PENDING', 'QUEUED', 'RETRYING'] },
          },
          data: { workload: 'LIVE', nextDispatchAt: new Date() },
        })
      }
      return this.receipt(
        await tx.classificationSubmission.create({
          data: {
            actor,
            key: input.key,
            fingerprint,
            workload,
            policyVersionId,
            reason: input.reason,
            items: {
              createMany: { data: jobs.map(({ id }) => ({ jobId: id })) },
            },
          },
          include: { items: { select: { jobId: true } } },
        }),
      )
    })
  }

  private receipt(submission: { id: string; items: { jobId: string }[] }) {
    return {
      id: submission.id,
      statusUrl: `/v1/submissions/${submission.id}`,
      jobIds: submission.items.map(({ jobId }) => jobId).sort(),
    }
  }

  async submission(id: string) {
    const saved = await this.db.classificationSubmission.findUnique({
      where: { id },
      select: {
        id: true,
        actor: true,
        workload: true,
        reason: true,
        policyVersionId: true,
        createdAt: true,
        policyVersion: { select: snapshotSelect },
        items: {
          select: { job: { select: { id: true, status: true } } },
          orderBy: { jobId: 'asc' },
        },
      },
    })
    if (!saved) throw new NotFoundException('Submission unavailable')
    const { items, ...summary } = saved
    const jobs = items.map(({ job }) => job)
    const completed = jobs.filter(({ status }) => status === 'SUCCEEDED').length
    const failed = jobs.filter(({ status }) => status === 'FAILED').length
    return {
      ...summary,
      jobs,
      total: jobs.length,
      completed,
      failed,
      pending: jobs.length - completed - failed,
    }
  }

  executionProfile() {
    return { execution: this.execution }
  }

  async jobs({
    after,
    limit,
    workload,
    status,
    postingId,
  }: {
    after?: string
    limit: number
    workload?: Workload
    status?: Prisma.ProcessingJobWhereInput['status']
    postingId?: string
  }) {
    const rows = await this.db.processingJob.findMany({
      where: {
        kind: 'CLASSIFICATION',
        workload: workload ?? { not: null },
        status,
        ...(postingId && { revision: { postingId } }),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      ...(after && { cursor: { id: after }, skip: 1 }),
      take: limit + 1,
      select: jobListSelect,
    })
    return page(rows.map(displayJob), limit)
  }

  async submissions({
    after,
    limit,
    workload,
  }: {
    after?: string
    limit: number
    workload?: Workload
  }) {
    return page(
      await this.db.classificationSubmission.findMany({
        where: { workload },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...(after && { cursor: { id: after }, skip: 1 }),
        take: limit + 1,
        select: submissionListSelect,
      }),
      limit,
    )
  }

  async job(id: string) {
    const row = await this.db.processingJob.findUnique({
      where: { id, kind: 'CLASSIFICATION' },
      select: {
        ...jobListSelect,
        attempts: {
          orderBy: { number: 'asc' },
          select: {
            number: true,
            startedAt: true,
            finishedAt: true,
            latencyMs: true,
            errorCode: true,
            trace: true,
          },
        },
        result: { include: resultInclude },
      },
    })
    if (!row) throw new NotFoundException('Classification job unavailable')
    return displayJob(row)
  }

  async currentResult(postingId: string) {
    return this.db.$transaction(
      async (tx) => {
        const revision = await tx.postingRevision.findFirst({
          where: { postingId },
          orderBy: { revision: 'desc' },
        })
        if (!revision) throw new NotFoundException('Posting unavailable')
        const policyVersionId = (await this.activeVersion(tx))?.activeVersionId
        if (!policyVersionId) return null
        return tx.classificationResult.findFirst({
          where: {
            postingRevisionId: revision.id,
            policyVersionId,
            configuration: { fingerprint: this.fingerprint },
          },
          include: resultInclude,
        })
      },
      { isolationLevel: 'RepeatableRead' },
    )
  }

  async history(
    postingId: string,
    { after, limit }: { after?: string; limit: number },
  ) {
    if (
      !(await this.db.jobPosting.findUnique({
        where: { id: postingId },
        select: { id: true },
      }))
    )
      throw new NotFoundException('Posting unavailable')
    return page(
      await this.db.classificationResult.findMany({
        where: { revision: { postingId }, id: after && { gt: after } },
        include: resultInclude,
        orderBy: { id: 'asc' },
        take: limit + 1,
      }),
      limit,
    )
  }

  async policies({ after, limit }: { after?: string; limit: number }) {
    return page(
      await this.db.policy.findMany({
        where: { id: after && { gt: after } },
        orderBy: { id: 'asc' },
        take: limit + 1,
      }),
      limit,
    )
  }

  async versions(
    slug: string,
    { after, limit }: { after?: string; limit: number },
  ) {
    const policy = await this.db.policy.findUnique({ where: { slug } })
    if (!policy) throw new NotFoundException('Policy unavailable')
    return page(
      await this.db.policyVersion.findMany({
        where: { policyId: policy.id, id: after && { gt: after } },
        select: policySelect,
        orderBy: { id: 'asc' },
        take: limit + 1,
      }),
      limit,
    )
  }

  async version(slug: string, version: string) {
    const row = await this.db.policyVersion.findFirst({
      where: {
        policy: { slug },
        ...(version === 'active'
          ? { activeFor: { isNot: null } }
          : { version }),
      },
      include: { sections: orderedSections },
    })
    if (!row) throw new NotFoundException('Policy version unavailable')
    return describeVersion(row)
  }

  async createDraft(
    slug: string,
    version: string,
    content: ReturnType<typeof policyContent>,
  ) {
    if (version === 'active')
      throw new BadRequestException('Reserved version name')
    return this.db.$transaction(async (tx) => {
      await lock(tx, `policy:${slug}`)
      const policy = await tx.policy.findUnique({ where: { slug } })
      if (!policy) throw new NotFoundException('Policy unavailable')
      const exists = await tx.policyVersion.findUnique({
        where: { policyId_version: { policyId: policy.id, version } },
      })
      if (exists) throw new ConflictException('Policy version already exists')
      const { sections, ...data } = content
      return describeVersion(
        await tx.policyVersion.create({
          data: {
            ...data,
            policyId: policy.id,
            version,
            sections: {
              create: sections.map((section, index) => ({
                ...section,
                position: index + 1,
              })),
            },
          },
          include: { sections: orderedSections },
        }),
      )
    })
  }

  private async withDraft<T>(
    slug: string,
    version: string,
    expected: number,
    change: (
      tx: Prisma.TransactionClient,
      draft: Prisma.PolicyVersionGetPayload<{ include: { sections: true } }>,
    ) => Promise<T>,
  ) {
    return this.db.$transaction(async (tx) => {
      await lock(tx, `policy:${slug}`)
      const draft = await tx.policyVersion.findFirst({
        where: { policy: { slug }, version },
        include: { sections: orderedSections },
      })
      if (!draft) throw new NotFoundException('Policy version unavailable')
      if (draft.state !== 'DRAFT' || draft.draftRevision !== expected)
        throw new ConflictException(
          'Policy is published or draft revision changed',
        )
      return change(tx, draft)
    })
  }

  editDraft(
    slug: string,
    version: string,
    expected: number,
    { sections, ...content }: ReturnType<typeof policyContent>,
  ) {
    return this.withDraft(slug, version, expected, async (tx, draft) => {
      await tx.policySection.deleteMany({ where: { versionId: draft.id } })
      return describeVersion(
        await tx.policyVersion.update({
          where: { id: draft.id },
          data: {
            ...content,
            draftRevision: { increment: 1 },
            sections: {
              create: sections.map((section, index) => ({
                ...section,
                position: index + 1,
              })),
            },
          },
          include: { sections: orderedSections },
        }),
      )
    })
  }

  publish(slug: string, version: string, expected: number, actor: string) {
    return this.withDraft(slug, version, expected, async (tx, draft) => {
      const content = policyContent(draft)
      const saved = await tx.policyVersion.update({
        where: { id: draft.id },
        data: {
          contentHash: contentDigest(content),
          state: 'PUBLISHED',
          publishedAt: new Date(),
          publishedBy: actor,
        },
        include: { sections: orderedSections },
      })
      await tx.policy.update({
        where: { id: draft.policyId },
        data: { activeVersionId: draft.id },
      })
      return describeVersion(saved)
    })
  }

  async operations() {
    return this.db.$transaction(
      async (tx) => {
        const activeId = (await this.activeVersion(tx))?.activeVersionId
        const [jobs, currentLabels, activePolicy, usage] = await Promise.all([
          tx.processingJob.groupBy({
            by: ['workload', 'status'],
            where: { kind: 'CLASSIFICATION', workload: { not: null } },
            _count: true,
          }),
          tx.$queryRaw<{ label: string; _count: number }[]>`
          SELECT c.label::text AS label, count(*)::int AS "_count"
          FROM "ClassificationResult" c
          JOIN "ModelConfiguration" m ON m.id = c."configurationId"
          JOIN "PostingRevision" r ON r.id = c."postingRevisionId"
          WHERE c."policyVersionId" = ${activeId ?? null} AND m.fingerprint = ${this.fingerprint}
            AND NOT EXISTS (SELECT 1 FROM "PostingRevision" newer WHERE newer."postingId" = r."postingId" AND newer.revision > r.revision)
          GROUP BY c.label
        `,
          activeId
            ? tx.policyVersion.findUnique({
                where: { id: activeId },
                select: { version: true },
              })
            : null,
          tx.classificationAttempt.aggregate({
            where: {
              finishedAt: { not: null },
              job: { configuration: { provider: { in: ['openai', 'groq'] } } },
            },
            _sum: { inputTokens: true, outputTokens: true, costUsd: true },
            _count: { _all: true, costUsd: true },
          }),
        ])
        return {
          jobs,
          currentLabels,
          activePolicy,
          execution: this.execution,
          usage: {
            attempts: usage._count._all,
            costReports: usage._count.costUsd,
            inputTokens: usage._sum.inputTokens,
            outputTokens: usage._sum.outputTokens,
            costUsd: usage._sum.costUsd?.toNumber() ?? null,
          },
        }
      },
      { isolationLevel: 'RepeatableRead' },
    )
  }

  async evaluations({ after, limit }: { after?: string; limit: number }) {
    return page(
      await this.db.evaluationRun.findMany({
        include: {
          policyVersion: { select: snapshotSelect },
          configuration: resultInclude.configuration,
        },
        where: { id: after && { gt: after } },
        orderBy: { id: 'asc' },
        take: limit + 1,
      }),
      limit,
    )
  }
}
