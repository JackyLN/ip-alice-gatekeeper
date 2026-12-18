import type {
  backendZod,
  PostingField,
  resultResponseSchema,
} from '@gatekeeper/contracts'

type Evidence = backendZod.infer<typeof resultResponseSchema>['evidence']
export type Span = {
  field: PostingField
  start: number
  end: number
  id: string
}

export function exactLocations(
  fields: Partial<Record<PostingField, string>>,
  evidence: Evidence,
): Span[] {
  return evidence.flatMap(({ quote, locations }, index) =>
    locations.flatMap(({ field, start, end }, occurrence) => {
      const source = fields[field] ?? ''
      return start >= 0 &&
        end > start &&
        end <= source.length &&
        source.slice(start, end) === quote
        ? [{ field, start, end, id: `quote-${index}-${occurrence}` }]
        : []
    }),
  )
}

export function evidenceSegments(text: string, spans: readonly Span[]) {
  const offsets = [
    ...new Set([
      0,
      text.length,
      ...spans.flatMap(({ start, end }) => [start, end]),
    ]),
  ].sort((a, b) => a - b)
  return offsets.slice(0, -1).map((offset, index) => {
    const active = spans.filter(
      ({ start, end }) => start <= offset && end > offset,
    )
    return { offset, active, chunk: text.slice(offset, offsets[index + 1]) }
  })
}
