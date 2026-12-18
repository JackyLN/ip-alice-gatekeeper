import { z } from 'zod'

export const labels = ['VIOLATING', 'ALLOWED', 'NEEDS_REVIEW'] as const

export const postingFields = [
  'title',
  'location',
  'department',
  'salary_range',
  'company_profile',
  'description',
  'requirements',
  'benefits',
  'telecommuting',
  'has_company_logo',
  'has_questions',
  'employment_type',
  'required_experience',
  'required_education',
  'industry',
  'function',
] as const

export const postingFieldsSchema = z.strictObject(
  Object.fromEntries(
    postingFields.map((field) => [field, z.string()]),
  ) as Record<(typeof postingFields)[number], z.ZodString>,
)

export const sourcePostingSchema = z.strictObject({
  jobId: z.string().regex(/^[1-9]\d*$/),
  fields: postingFieldsSchema,
})
export type SourcePosting = z.infer<typeof sourcePostingSchema>

export const policySeedSchema = z
  .strictObject({
    slug: z.string().min(1),
    version: z.string().min(1),
    title: z.string().min(1),
    description: z.string().min(1),
    exceptions: z.array(z.string().min(1)),
    sections: z
      .array(
        z.strictObject({
          key: z.string().min(1),
          title: z.string().min(1),
          rule: z.string().min(1),
        }),
      )
      .min(1),
  })
  .refine(
    ({ sections }) =>
      new Set(sections.map(({ key }) => key)).size === sections.length,
    'Policy section IDs must be unique',
  )

export const readinessSchema = z.object({
  status: z.enum(['ready', 'unavailable']),
  checks: z.object({ database: z.boolean(), redis: z.boolean() }),
})

export const smokeJob = {
  queue: 'foundation-smoke',
  name: 'infrastructure-check',
  attempts: 3,
} as const

export type SmokePayload = { failBeforeAttempt: number }

export const smokeRequestSchema = z.strictObject({
  outcome: z.enum(['success', 'retry', 'failure']).default('success'),
})

export const datasetSummarySchema = z.object({
  postings: z.number().int().nonnegative(),
  revisions: z.number().int().nonnegative(),
  imports: z.array(
    z.object({ revision: z.string(), count: z.number().int().nonnegative() }),
  ),
})

export const activePolicySummarySchema = z.object({
  version: z.string(),
  title: z.string(),
  contentHash: z.string(),
})

const classificationShape = {
  job_id: z.string(),
  label: z.enum(labels),
  policy_sections: z.array(z.string()),
  evidence: z.array(z.string()),
  rationale: z.string(),
  confidence: z.number(),
  policy_version: z.string(),
}

const nonblank = (max: number) =>
  z
    .string()
    .max(max)
    .refine((text) => text.trim().length > 0)
const uniqueStrings = (maxItems: number, maxLength: number) =>
  z
    .array(nonblank(maxLength))
    .max(maxItems)
    .refine((values) => new Set(values).size === values.length)

export const classificationResultSchema = z.strictObject({
  ...classificationShape,
  job_id: nonblank(128),
  policy_sections: uniqueStrings(20, 64),
  evidence: uniqueStrings(12, 1000),
  rationale: nonblank(400),
  confidence: z.number().min(0).max(1),
  policy_version: nonblank(64),
})
export type ClassificationResult = z.infer<typeof classificationResultSchema>

export const classificationWireSchema = z.toJSONSchema(
  z.strictObject(classificationShape),
  {
    target: 'draft-7',
    unrepresentable: 'throw',
  },
)
delete classificationWireSchema.$schema

export const policyOutputRulesSchema = z.strictObject({
  reviewOnlySections: uniqueStrings(100, 64).default([]),
})

export const policySnapshotSchema = z
  .strictObject({
    id: nonblank(128),
    contentHash: z.string().regex(/^[a-f0-9]{64}$/u),
    version: nonblank(64),
    title: nonblank(250),
    description: nonblank(4000),
    exceptions: z.array(nonblank(4000)).max(100),
    sections: z
      .array(
        z.strictObject({
          key: nonblank(64),
          title: nonblank(250),
          rule: nonblank(4000),
        }),
      )
      .min(1)
      .max(100),
    outputRules: policyOutputRulesSchema,
  })
  .refine(({ sections, outputRules }) => {
    const keys = new Set(sections.map(({ key }) => key))
    return (
      keys.size === sections.length &&
      outputRules.reviewOnlySections.every((key) => keys.has(key))
    )
  }, 'Policy output rules must reference unique, existing sections')

type PolicyData = z.infer<typeof policySnapshotSchema>
export type PolicySnapshot = Readonly<
  Omit<PolicyData, 'exceptions' | 'sections' | 'outputRules'> & {
    exceptions: readonly string[]
    sections: readonly Readonly<PolicyData['sections'][number]>[]
    outputRules: { readonly reviewOnlySections: readonly string[] }
  }
>
export type PostingField = (typeof postingFields)[number]
