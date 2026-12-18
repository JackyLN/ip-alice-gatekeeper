import { z } from 'zod'
import {
  classificationResultSchema,
  labels,
  policySnapshotSchema,
  postingFieldsSchema,
  postingFields,
} from './core.js'

export const uuidSchema = z.uuid()
export const versionSchema = z
  .string()
  .regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/u)
export const workloadSchema = z.enum(['LIVE', 'BATCH', 'BACKFILL'])
export const processingStatusSchema = z.enum([
  'PENDING',
  'QUEUED',
  'RUNNING',
  'RETRYING',
  'SUCCEEDED',
  'FAILED',
])
export const classificationQueues = [
  'classification-live',
  'classification-batch',
  'classification-backfill',
] as const
export const dispatchAttempts = 3

export const pageSchema = z.strictObject({
  after: uuidSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
})
export const postingQuerySchema = pageSchema.extend({
  q: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .regex(/^[^\0]+$/u)
    .optional(),
  label: z.enum([...labels, 'UNCLASSIFIED']).optional(),
  status: processingStatusSchema.optional(),
  policyVersionId: uuidSchema.optional(),
  sort: z.enum(['asc', 'desc']).default('asc'),
  section: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[^\0]+$/u)
    .optional(),
  source: z
    .string()
    .min(1)
    .max(64)
    .regex(/^[^\0]+$/u)
    .optional(),
})
export const postingCreateSchema = z.strictObject({
  sourceId: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/u),
  fields: postingFieldsSchema.refine(
    (fields) =>
      fields.title.trim().length > 0 &&
      Object.values(fields).every((value) => !value.includes('\0')) &&
      Object.values(fields).reduce(
        (sum, value) => sum + Buffer.byteLength(value),
        0,
      ) <= 8000,
    'A title and at most 8000 UTF-8 bytes of posting fields are required',
  ),
})
export const submissionSchema = z.strictObject({
  key: uuidSchema,
  expectedMode: z.enum(['mock', 'live']).optional(),
  policyVersionId: uuidSchema.optional(),
})
const postingIds = z
  .array(uuidSchema)
  .min(1)
  .max(100)
  .refine(
    (ids) => new Set(ids).size === ids.length,
    'Posting IDs must be unique',
  )
export const batchSchema = submissionSchema.extend({ postingIds })
export const backfillSchema = batchSchema.extend({
  policyVersionId: uuidSchema,
  reason: z
    .string()
    .trim()
    .min(1)
    .max(240)
    .regex(/^[^\0]+$/u),
})

export const publicationSchema = z.strictObject({
  draftRevision: z.number().int().min(1),
})
const { title, description, exceptions, sections, outputRules } =
  policySnapshotSchema.shape
const policyContent = z.strictObject({
  title,
  description,
  exceptions,
  sections,
  outputRules,
})
const policyChange = policyContent.extend(publicationSchema.shape)
export const policyEditSchema = policyChange.refine(
  (input) => validPolicyContent(input),
  'Invalid policy content or section links',
)
export const policyDraftSchema = policyContent
  .extend({ version: versionSchema })
  .refine(
    (input) => validPolicyContent(input),
    'Invalid policy content or section links',
  )
function validPolicyContent(input: z.infer<typeof policyContent>) {
  return (
    !JSON.stringify(input).includes('\\u0000') &&
    Buffer.byteLength(JSON.stringify(input)) <= 6500 &&
    policySnapshotSchema.safeParse({
      title: input.title,
      description: input.description,
      exceptions: input.exceptions,
      sections: input.sections,
      outputRules: input.outputRules,
      id: 'draft',
      version: 'draft',
      contentHash: '0'.repeat(64),
    }).success
  )
}

export const workerExecutionSchema = z.strictObject({
  revision: z.literal(1),
  mode: z.enum(['mock', 'live']),
  strategy: z.enum(['openai-only', 'groq-only', 'hybrid']),
  prompt: z.enum(['recruitment-labeling-1', 'recruitment-labeling-2']),
  openaiEffort: z.enum(['low', 'medium', 'high']),
  groqEffort: z.enum(['low', 'medium', 'high']),
  reviewEscalation: z.boolean(),
  technicalFallback: z.boolean(),
  validationFallback: z.boolean(),
  riskEscalation: z.boolean(),
})
export type WorkerExecution = z.infer<typeof workerExecutionSchema>
export const workerSettingsSchema = z.strictObject({
  execution: workerExecutionSchema,
  providers: z.unknown(),
  budget: z.unknown(),
  evidence: z.literal('strict-exact'),
})

export function readWorkerExecution(env: NodeJS.ProcessEnv = process.env) {
  const flag = (name: string) => {
    if (env[name] !== undefined && !['true', 'false'].includes(env[name]))
      throw new Error(`Invalid ${name}`)
    return env[name] === 'true'
  }
  const strategy = env.CLASSIFICATION_STRATEGY ?? 'openai-only'
  return workerExecutionSchema.parse({
    revision: 1,
    mode: env.CLASSIFICATION_MODE ?? 'mock',
    strategy,
    prompt: env.CLASSIFICATION_PROMPT ?? 'recruitment-labeling-2',
    openaiEffort: env.OPENAI_REASONING_EFFORT ?? 'low',
    groqEffort: env.GROQ_REASONING_EFFORT ?? 'low',
    reviewEscalation:
      strategy === 'hybrid' && flag('CLASSIFICATION_ESCALATE_REVIEW'),
    technicalFallback:
      strategy === 'hybrid' && flag('CLASSIFICATION_TECHNICAL_FALLBACK'),
    riskEscalation:
      strategy === 'hybrid' && flag('CLASSIFICATION_ESCALATE_RISK'),
    validationFallback:
      strategy === 'hybrid' && flag('CLASSIFICATION_VALIDATION_FALLBACK'),
  })
}

const date = z.iso.datetime()
export const postingResponseSchema = z.object({
  id: uuidSchema,
  source: z.string(),
  sourceId: z.string(),
  createdAt: date,
  revision: z.object({
    id: uuidSchema,
    revision: z.number().int(),
    fields: postingFieldsSchema,
    sourceHash: z.string(),
    createdAt: date,
  }),
})
export function paginated<T extends z.ZodType>(item: T) {
  return z.object({ items: z.array(item), next: uuidSchema.nullable() })
}
export const policySummarySchema = z.object({
  id: uuidSchema,
  version: versionSchema,
  title: z.string(),
  draftRevision: z.number().int(),
  state: z.enum(['DRAFT', 'PUBLISHED']),
  contentHash: z.string().nullable(),
  publishedBy: z.string().nullable(),
  publishedAt: date.nullable(),
})
export const policyVersionResponseSchema = policySummarySchema.extend(
  policyContent.shape,
)
export const policyListItemSchema = z.object({
  id: uuidSchema,
  slug: z.string(),
  activeVersionId: uuidSchema.nullable(),
})
export const resultResponseSchema = z.object({
  id: uuidSchema,
  jobId: uuidSchema,
  postingRevisionId: uuidSchema,
  policyVersionId: uuidSchema,
  configurationId: uuidSchema,
  createdAt: date,
  output: classificationResultSchema.nullable(),
  evidence: z.array(
    z.object({
      quote: z.string(),
      truncated: z.literal(true).optional(),
      locations: z.array(
        z.object({
          field: z.enum(postingFields),
          start: z.number().int(),
          end: z.number().int(),
        }),
      ),
    }),
  ),
  policyVersion: policySummarySchema.pick({
    id: true,
    version: true,
    contentHash: true,
  }),
  configuration: z.object({
    id: uuidSchema,
    provider: z.string(),
    model: z.string(),
    prompt: z.string(),
    settings: z.unknown(),
  }),
})
const latency = z.number().int().nonnegative()
const harnessAttemptSchema = z.object({
  number: z.number().int().positive(),
  provider: z.string(),
  model: z.string(),
  maxOutputTokens: z.number().int().positive(),
  latencyMs: latency,
  providerLatencyMs: latency.optional(),
  validationLatencyMs: latency.optional(),
  admissionWaitMs: latency.optional(),
  outcome: z.enum(['validated', 'failed', 'interrupted']),
  error: z.string().optional(),
  finishReason: z.string().optional(),
  usage: z.object({
    status: z.enum(['reported', 'partial', 'unavailable']),
    inputTokens: latency.optional(),
    outputTokens: latency.optional(),
    reasoningTokens: latency.optional(),
  }),
  cost: z.discriminatedUnion('status', [
    z.object({ status: z.literal('unavailable') }),
    z.object({
      status: z.literal('estimated'),
      usd: z.number().nonnegative(),
      pricingSource: z.string(),
      pricingAsOf: z.iso.date(),
    }),
  ]),
  retry: z.object({ reason: z.string(), delayMs: latency }).optional(),
})
const executionTraceSchema = z.object({
  executionId: uuidSchema,
  jobId: uuidSchema,
  policySnapshot: z.object({
    id: uuidSchema,
    version: versionSchema.nullable(),
    contentHash: z.string().nullable(),
  }),
  promptVersion: z.string(),
  latencyMs: latency,
  attempts: z.array(harnessAttemptSchema),
  reasoningEffort: z.object({
    openai: workerExecutionSchema.shape.openaiEffort,
    groq: workerExecutionSchema.shape.groqEffort,
  }),
  finalFailure: z.string().optional(),
})
export const jobResponseSchema = z.object({
  id: uuidSchema,
  workload: workloadSchema,
  status: processingStatusSchema,
  postingRevisionId: uuidSchema,
  policyVersionId: uuidSchema,
  configurationId: uuidSchema,
  attemptsMade: z.number().int(),
  errorCode: z.string().nullable(),
  createdAt: date,
  finishedAt: date.nullable(),
  attempts: z.array(
    z.object({
      number: z.number().int(),
      startedAt: date,
      finishedAt: date.nullable(),
      latencyMs: z.number().int().nullable(),
      errorCode: z.string().nullable(),
      trace: executionTraceSchema.nullable(),
    }),
  ),
  result: resultResponseSchema.nullable(),
})
export const acceptedSubmissionSchema = z.object({
  id: uuidSchema,
  statusUrl: z.string(),
  jobIds: z.array(uuidSchema),
})
export const submissionResponseSchema = z.object({
  id: uuidSchema,
  actor: z.string(),
  workload: workloadSchema,
  reason: z.string().nullable(),
  policyVersionId: uuidSchema,
  createdAt: date,
  total: z.number().int(),
  pending: z.number().int(),
  completed: z.number().int(),
  failed: z.number().int(),
  policyVersion: policySummarySchema.pick({
    id: true,
    version: true,
    contentHash: true,
  }),
  jobs: z.array(jobResponseSchema.pick({ id: true, status: true })),
})
export const operationsResponseSchema = z.object({
  execution: workerExecutionSchema,
  jobs: z.array(
    z.object({
      workload: workloadSchema,
      status: processingStatusSchema,
      _count: z.number().int(),
    }),
  ),
  currentLabels: z.array(
    z.object({ label: z.enum(labels), _count: z.number().int() }),
  ),
})
export const evaluationRunSchema = z.object({
  id: uuidSchema,
  datasetRevision: z.string(),
  partitionHash: z.string(),
  codeRevision: z.string(),
  policyVersionId: uuidSchema,
  configurationId: uuidSchema,
  status: processingStatusSchema,
  startedAt: date.nullable(),
  finishedAt: date.nullable(),
  metrics: z.unknown(),
})

export const policyComparisonSchema = z.object({
  from: policyVersionResponseSchema,
  to: policyVersionResponseSchema,
})
export const policyComparisonQuerySchema = z.strictObject({
  from: versionSchema,
  to: versionSchema,
})
export { z as backendZod }

export const roleSchema = z.enum(['reader', 'analyst', 'editor', 'publisher'])
export const identitySchema = z.object({ actor: z.string(), role: roleSchema })
export const configurationSchema = resultResponseSchema.shape.configuration
export const policyReferenceSchema = resultResponseSchema.shape.policyVersion
export const postingListItemSchema = postingResponseSchema.extend({
  decision: z
    .object({
      label: z.enum(labels),
      createdAt: date,
      rationale: z.string(),
      policyVersion: versionSchema,
      provider: z.string(),
      policySections: z.array(z.string()),
    })
    .nullable(),
  processing: z
    .object({ id: uuidSchema, status: processingStatusSchema })
    .nullable(),
})
export const jobsQuerySchema = pageSchema.extend({
  workload: workloadSchema.optional(),
  status: processingStatusSchema.optional(),
  postingId: uuidSchema.optional(),
})
export const jobListItemSchema = jobResponseSchema
  .omit({ attempts: true, result: true })
  .extend({
    updatedAt: date,
    postingId: uuidSchema,
    policyVersion: policyReferenceSchema,
    configuration: configurationSchema,
  })
export const jobDetailSchema = jobListItemSchema.extend({
  attempts: jobResponseSchema.shape.attempts,
  result: jobResponseSchema.shape.result,
})
export const submissionsQuerySchema = pageSchema.extend({
  workload: workloadSchema.optional(),
})
export const submissionListItemSchema = submissionResponseSchema.omit({
  jobs: true,
  pending: true,
  completed: true,
  failed: true,
  total: true,
})
export const executionResponseSchema = z.object({
  execution: workerExecutionSchema,
})

const confusionRow = z.object({
  ALLOWED: z.number().int(),
  VIOLATING: z.number().int(),
  NEEDS_REVIEW: z.number().int(),
  FAILED: z.number().int(),
})
const metric = z.number().nullable()
export const evaluationReportSchema = z.object({
  id: z.string(),
  title: z.string(),
  kind: z.enum([
    'development',
    'replay',
    'live-hybrid',
    'validation',
    'synthetic',
  ]),
  partition: z.string(),
  policy: versionSchema,
  prompt: z.string(),
  models: z.string(),
  sampleSize: z.number().int(),
  pending: z.number().int().optional(),
  note: z.string().optional(),
  precision: metric.optional(),
  recall: metric.optional(),
  f1: metric.optional(),
  coverage: metric.optional(),
  review: metric.optional(),
  failed: metric.optional(),
  evidence: metric.optional(),
  escalations: metric.optional(),
  input: metric.optional(),
  output: metric.optional(),
  reasoning: metric.optional(),
  reports: metric.optional(),
  p50: metric.optional(),
  p95: metric.optional(),
  costPerThousand: metric.optional(),
  agreement: metric.optional(),
  matrix: z
    .object({ legitimate: confusionRow, fraud: confusionRow })
    .optional(),
})
export const evaluationReportsSchema = z.object({
  source: z.string(),
  reports: z.array(evaluationReportSchema),
})
export const evaluationListItemSchema = evaluationRunSchema.extend({
  policyVersion: policyReferenceSchema,
  configuration: configurationSchema,
})
