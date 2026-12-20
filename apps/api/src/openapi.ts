import {
  backendZod as z,
  acceptedSubmissionSchema,
  backfillSchema,
  batchSchema,
  evaluationListItemSchema,
  jobDetailSchema,
  jobListItemSchema,
  jobsQuerySchema,
  submissionListItemSchema,
  submissionsQuerySchema,
  identitySchema,
  executionResponseSchema,
  postingListItemSchema,
  pageSchema,
  paginated,
  policyComparisonQuerySchema,
  policyComparisonSchema,
  policyDraftSchema,
  policyEditSchema,
  policyListItemSchema,
  policySummarySchema,
  policyVersionResponseSchema,
  postingCreateSchema,
  postingQuerySchema,
  postingResponseSchema,
  publicationSchema,
  resultResponseSchema,
  submissionResponseSchema,
  submissionSchema,
} from '@gatekeeper/contracts'
import {
  workspaceEvaluationReportsSchema,
  workspaceOperationsSchema,
} from '@gatekeeper/contracts/evaluation-reports'

type Operation = {
  method: 'get' | 'post' | 'patch'
  path: string
  summary: string
  role?: string
  result: z.ZodType
  body?: z.ZodType
  query?: z.ZodObject
  status?: number
}

const operations: Operation[] = [
  {
    method: 'get',
    path: '/v1/me',
    summary: 'Resolve authenticated actor and role',
    result: identitySchema,
  },
  {
    method: 'get',
    path: '/v1/execution',
    summary: 'Read the current submission execution profile',
    result: executionResponseSchema,
  },
  {
    method: 'get',
    path: '/v1/processing-jobs',
    summary: 'List durable classification jobs',
    result: paginated(jobListItemSchema),
    query: jobsQuerySchema,
  },
  {
    method: 'get',
    path: '/v1/submissions',
    summary: 'List durable submission groups',
    result: paginated(submissionListItemSchema),
    query: submissionsQuerySchema,
  },

  {
    method: 'get',
    path: '/v1/openapi.json',
    summary: 'Read API specification',
    result: z
      .object({ openapi: z.string(), paths: z.record(z.string(), z.unknown()) })
      .loose(),
  },
  {
    method: 'get',
    path: '/v1/postings',
    summary:
      'Search latest posting revisions and filter current labels or policy sections',
    result: paginated(postingListItemSchema),
    query: postingQuerySchema,
  },
  {
    method: 'get',
    path: '/v1/postings/{id}',
    summary: 'Read latest posting revision',
    result: postingResponseSchema,
  },
  {
    method: 'get',
    path: '/v1/postings/{id}/revisions/{revisionId}',
    summary: 'Read the pinned posting revision for historical evidence',
    result: postingResponseSchema,
  },
  {
    method: 'post',
    path: '/v1/postings',
    summary: 'Create an immutable manual posting',
    role: 'analyst',
    result: postingResponseSchema,
    body: postingCreateSchema,
    status: 201,
  },
  {
    method: 'post',
    path: '/v1/postings/{id}/classifications',
    summary: 'Submit live-lane classification',
    role: 'analyst',
    result: acceptedSubmissionSchema,
    body: submissionSchema,
    status: 202,
  },
  {
    method: 'post',
    path: '/v1/classifications/batch',
    summary: 'Submit up to 100 batch items',
    role: 'analyst',
    result: acceptedSubmissionSchema,
    body: batchSchema,
    status: 202,
  },
  {
    method: 'post',
    path: '/v1/backfills',
    summary: 'Submit a bounded policy reclassification',
    role: 'publisher',
    result: acceptedSubmissionSchema,
    body: backfillSchema,
    status: 202,
  },
  {
    method: 'get',
    path: '/v1/classifications/{id}',
    summary: 'Read job, attempts and result',
    result: jobDetailSchema,
  },
  {
    method: 'get',
    path: '/v1/submissions/{id}',
    summary: 'Read durable submission progress',
    result: submissionResponseSchema,
  },
  {
    method: 'get',
    path: '/v1/postings/{id}/classifications/current',
    summary:
      'Read result for current active snapshot and execution configuration',
    result: z.object({ result: resultResponseSchema.nullable() }),
  },
  {
    method: 'get',
    path: '/v1/postings/{id}/classifications',
    summary: 'Read immutable result history',
    result: paginated(resultResponseSchema),
    query: pageSchema,
  },
  {
    method: 'get',
    path: '/v1/policies',
    summary: 'List policies',
    result: paginated(policyListItemSchema),
    query: pageSchema,
  },
  {
    method: 'get',
    path: '/v1/policies/{slug}/versions',
    summary: 'List policy versions',
    result: paginated(policySummarySchema),
    query: pageSchema,
  },
  {
    method: 'get',
    path: '/v1/policies/{slug}/versions/{version}',
    summary: 'Read a policy version or use active for the published pointer',
    result: policyVersionResponseSchema,
  },
  {
    method: 'get',
    path: '/v1/policies/{slug}/compare',
    summary: 'Read two versions for comparison',
    result: policyComparisonSchema,
    query: policyComparisonQuerySchema,
  },
  {
    method: 'post',
    path: '/v1/policies/{slug}/versions',
    summary: 'Create a policy draft',
    role: 'editor',
    result: policyVersionResponseSchema,
    body: policyDraftSchema,
    status: 201,
  },
  {
    method: 'patch',
    path: '/v1/policies/{slug}/versions/{version}',
    summary: 'Replace draft content at an expected draft revision',
    role: 'editor',
    result: policyVersionResponseSchema,
    body: policyEditSchema,
  },
  {
    method: 'post',
    path: '/v1/policies/{slug}/versions/{version}/publish',
    summary: 'Publish and activate a draft atomically',
    role: 'publisher',
    result: policyVersionResponseSchema,
    body: publicationSchema,
  },
  {
    method: 'get',
    path: '/v1/operations',
    summary: 'Read durable workload counts and current labels',
    role: 'analyst',
    result: workspaceOperationsSchema,
  },
  {
    method: 'get',
    path: '/v1/evaluation-reports',
    summary: 'Read sanitized development evaluation reports',
    result: workspaceEvaluationReportsSchema,
    role: 'analyst',
  },
  {
    method: 'get',
    path: '/v1/evaluations',
    summary: 'Read evaluation run metadata and aggregate metrics',
    role: 'analyst',
    result: paginated(evaluationListItemSchema),
    query: pageSchema,
  },
]

function schema(value: z.ZodType, io: 'input' | 'output') {
  const definition = z.toJSONSchema(value, { io })
  delete definition.$schema
  return definition
}

const paths: Record<string, Record<string, unknown>> = {}
for (const operation of operations) {
  const { path, method, summary, role, result, body, query, status } = operation
  const pathParams = [...path.matchAll(/\{([^}]+)\}/gu)].map(([, name]) => ({
    name,
    in: 'path',
    required: true,
    schema: {
      type: 'string',
      ...((name === 'id' || name === 'revisionId') && { format: 'uuid' }),
    },
  }))
  const queryParams = Object.entries(query?.shape ?? {}).map(
    ([name, value]) => ({
      name,
      in: 'query',
      required: name === 'from' || name === 'to',
      schema: schema(value as z.ZodType, 'output'),
    }),
  )
  ;(paths[path] ??= {})[method] = {
    summary,
    'x-minimum-role': role ?? 'reader',
    parameters: [...pathParams, ...queryParams],
    ...(body && {
      requestBody: {
        required: true,
        content: { 'application/json': { schema: schema(body, 'input') } },
      },
    }),
    responses: {
      [status ?? 200]: {
        description: 'Success',
        content: { 'application/json': { schema: schema(result, 'output') } },
      },
      400: { description: 'Invalid request' },
      401: { description: 'Missing or invalid bearer credential' },
      403: { description: 'Insufficient role' },
      404: { description: 'Resource unavailable' },
      ...(body && {
        409: { description: 'Conflicting state or idempotency key' },
      }),
      ...(status === 202 && {
        429: { description: 'Submission quota exceeded' },
        503: { description: 'Active policy unavailable' },
      }),
    },
  }
}

export const openApi = {
  openapi: '3.1.0',
  info: { title: 'Gatekeeper API', version: '1.0.0' },
  paths,
  security: [{ bearerAuth: [] }],
  components: {
    securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer' } },
  },
}
