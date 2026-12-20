import {
  backendZod as z,
  evaluationReportSchema,
  evaluationReportsSchema,
  operationsResponseSchema,
} from './backend.js'

// The official freeze pins the original contracts used by the evaluator.
// Extend the workspace response independently so it can still verify that freeze.
export const workspaceEvaluationReportsSchema = evaluationReportsSchema.extend({
  officialDetails: z
    .object({
      freezeSha256: z.string(),
      policySha256: z.string(),
      scorer: z.string(),
      attemptPolicy: z.string(),
      scheduledMs: z.object({ p50: z.number(), p95: z.number() }),
      schema: z.object({
        passes: z.number().int(),
        dispatches: z.number().int(),
      }),
      evidence: z.object({
        passes: z.number().int(),
        checked: z.number().int(),
      }),
    })
    .optional(),
  comparisonIds: z.array(z.string()).optional(),
  reports: z.array(
    evaluationReportSchema.extend({
      kind: z.enum([
        ...evaluationReportSchema.shape.kind.options,
        'official',
        'live-application',
      ]),
      reportUrl: z.string().optional(),
      triageRecall: z.number().nullable().optional(),
      legitimateReviewRate: z.number().nullable().optional(),
      structuredOutputPassRate: z.number().nullable().optional(),
      providerP50: z.number().nullable().optional(),
      providerP95: z.number().nullable().optional(),
      admissionP50: z.number().nullable().optional(),
      admissionP95: z.number().nullable().optional(),
      totalCostUsd: z.number().optional(),
    }),
  ),
})

export const workspaceOperationsSchema = operationsResponseSchema.extend({
  activePolicy: z.object({ version: z.string() }).nullable(),
  usage: z.object({
    attempts: z.number().int(),
    costReports: z.number().int(),
    inputTokens: z.number().int().nullable(),
    outputTokens: z.number().int().nullable(),
    costUsd: z.number().nullable(),
  }),
})
