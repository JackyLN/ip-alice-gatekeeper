import type { LabelingPosting } from './prompt.js'

export function observablePostingRisk(posting: LabelingPosting) {
  const p = posting.fields.company_profile?.trim() ?? ''
  const text = [
    posting.fields.description,
    posting.fields.requirements,
    posting.fields.benefits,
  ].join(' ')
  return [
    ...(!p || /^#URL_[\da-f]+#$/iu.test(p)
      ? ['missing-or-placeholder-employer-profile']
      : []),
    ...(/\b(?:application fee|training fee|starter kit|bank details|social security number|right to work|gift cards?|forward (?:checks|funds|packages)|reship(?:ping)?)\b/iu.test(
      text,
    )
      ? ['payment-identity-or-forwarding-language']
      : []),
  ]
}
