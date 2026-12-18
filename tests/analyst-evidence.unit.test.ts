import { expect, it } from 'vitest'
import {
  evidenceSegments,
  exactLocations,
} from '../apps/web/src/analyst/evidence'

it('preserves original text while marking overlapping UTF-16 spans and rejecting incorrect locations', () => {
  const description = '🧪 café <b>café</b>'
  const spans = exactLocations({ description }, [
    {
      quote: 'café',
      locations: [
        { field: 'description', start: 3, end: 7 },
        { field: 'description', start: 11, end: 15 },
        { field: 'description', start: 2, end: 6 },
      ],
    },
    {
      quote: 'fé <b>',
      locations: [{ field: 'description', start: 5, end: 11 }],
    },
    {
      quote: 'café',
      locations: [{ field: 'company_profile', start: 0, end: 4 }],
    },
  ])
  expect(spans.map(({ id }) => id)).toEqual([
    'quote-0-0',
    'quote-0-1',
    'quote-1-0',
  ])
  const segments = evidenceSegments(description, spans)
  expect(segments.map(({ chunk }) => chunk).join('')).toBe(description)
  expect(
    segments
      .filter(({ active }) => active.length)
      .map(({ chunk, active }) => [chunk, active.length]),
  ).toEqual([
    ['ca', 1],
    ['fé', 2],
    [' <b>', 1],
    ['café', 1],
  ])
})
