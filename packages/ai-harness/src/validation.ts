import {
  classificationResultSchema,
  postingFields,
} from '@gatekeeper/contracts'
import type {
  ClassificationResult,
  PolicySnapshot,
  PostingField,
} from '@gatekeeper/contracts'
import type { LabelingPosting } from './prompt.js'

export type ValidationErrorCode =
  | 'INVALID_STRUCTURED_OUTPUT'
  | 'IDENTITY_MISMATCH'
  | 'UNKNOWN_POLICY_SECTION'
  | 'LABEL_POLICY_CONFLICT'
  | 'FABRICATED_EVIDENCE'

export interface EvidenceLocation {
  field: PostingField
  start: number
  end: number
}

export interface VerifiedEvidence {
  quote: string
  locations: EvidenceLocation[]
  truncated?: true
}

export function verifyEvidence(
  quote: string,
  fields: LabelingPosting['fields'],
): VerifiedEvidence {
  const locations: EvidenceLocation[] = []
  if (!quote.length) return { quote, locations }
  for (const field of postingFields) {
    const text = Object.hasOwn(fields, field) ? fields[field] : undefined
    if (typeof text !== 'string') continue
    for (
      let start = text.indexOf(quote);
      start !== -1;
      start = text.indexOf(quote, start + 1)
    ) {
      if (locations.length === 128) return { quote, locations, truncated: true }
      locations.push({ field, start, end: start + quote.length })
    }
  }
  return { quote, locations }
}

type ValidationResult =
  | { valid: true; result: ClassificationResult; evidence: VerifiedEvidence[] }
  | { valid: false; code: ValidationErrorCode }

export function validateClassification(
  raw: string,
  posting: LabelingPosting,
  policy: PolicySnapshot,
): ValidationResult {
  let json: unknown
  try {
    json = JSON.parse(raw)
  } catch {
    return { valid: false, code: 'INVALID_STRUCTURED_OUTPUT' }
  }
  const checked = classificationResultSchema.safeParse(json)
  if (!checked.success)
    return { valid: false, code: 'INVALID_STRUCTURED_OUTPUT' }
  const result = checked.data
  if (
    result.job_id !== posting.jobId ||
    result.policy_version !== policy.version
  ) {
    return { valid: false, code: 'IDENTITY_MISMATCH' }
  }
  const knownSections = new Set(policy.sections.map(({ key }) => key))
  if (result.policy_sections.some((key) => !knownSections.has(key))) {
    return { valid: false, code: 'UNKNOWN_POLICY_SECTION' }
  }
  if (
    (result.label === 'ALLOWED' && result.policy_sections.length > 0) ||
    (result.label === 'VIOLATING' &&
      (!result.evidence.length ||
        !result.policy_sections.some(
          (key) => !policy.outputRules.reviewOnlySections.includes(key),
        )))
  ) {
    return { valid: false, code: 'LABEL_POLICY_CONFLICT' }
  }
  const evidence = result.evidence.map((quote) =>
    verifyEvidence(quote, posting.fields),
  )
  if (evidence.some(({ locations }) => !locations.length)) {
    return { valid: false, code: 'FABRICATED_EVIDENCE' }
  }
  return { valid: true, result, evidence }
}
