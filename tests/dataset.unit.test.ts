import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import {
  postingFields,
  sourcePostingSchema,
} from '../packages/contracts/dist/index.js'
import {
  parseDevelopmentPostings,
  purposeSplit,
  purposes,
} from '../evaluation/src/dataset.js'

const cases = [
  { purpose: 'prompt-development', split: 'development' },
  { purpose: 'few-shot', split: 'development' },
  { purpose: 'model-selection', split: 'selection' },
  { purpose: 'fine-tuning', split: 'development' },
  { purpose: 'router-optimization', split: 'selection' },
  { purpose: 'validation', split: 'validation' },
] as const
const syntheticPosting = (jobId: string) =>
  JSON.stringify({
    jobId,
    fields: Object.fromEntries(postingFields.map((field) => [field, ''])),
  })

describe('development corpus isolation', () => {
  it.each(cases)(
    'rejects holdout rows on the $purpose path',
    ({ purpose, split }) => {
      expect(purposeSplit[purpose]).toBe(split)
      const files = {
        [split]: [syntheticPosting('7'), syntheticPosting('12')].join('\n'),
      }
      const fixed = new Set(['12', '33'])
      expect(() =>
        parseDevelopmentPostings(files[purposeSplit[purpose]], fixed),
      ).toThrow('Fixed evaluation ID')
      expect(
        parseDevelopmentPostings(syntheticPosting('7'), fixed).map(
          ({ jobId }) => jobId,
        ),
      ).toEqual(['7'])
    },
  )

  it('covers every supported development purpose', () => {
    expect(cases.map(({ purpose }) => purpose).sort()).toEqual(
      [...purposes].sort(),
    )
  })

  it('preserves original text and rejects gold at either schema boundary', () => {
    const fields = Object.fromEntries(postingFields.map((key) => [key, '']))
    fields.description = '  “Apply”\r\nLine two  '
    const input = { jobId: '3', fields }
    expect(sourcePostingSchema.parse(input)).toEqual(input)
    expect(sourcePostingSchema.safeParse({ ...input, gold: 1 }).success).toBe(
      false,
    )
    expect(
      sourcePostingSchema.safeParse({
        ...input,
        fields: { ...fields, fraudulent: '1' },
      }).success,
    ).toBe(false)
    expect(
      sourcePostingSchema.safeParse({ ...input, jobId: '03' }).success,
    ).toBe(false)
  })

  it('rejects a substituted source before CSV processing', async () => {
    const { loadDataset } = await import('../evaluation/src/dataset.js')
    await expect(loadDataset(new Uint8Array([0]))).rejects.toThrow('checksum')
  })
})

describe('policy v1 source', () => {
  it('preserves all sections, disposition language and published exceptions', async () => {
    const seed = JSON.parse(
      await readFile(
        new URL('../policies/recruitment-fraud-v1.json', import.meta.url),
        'utf8',
      ),
    )
    expect(seed.sections.map(({ key }: { key: string }) => key)).toEqual([
      '§1',
      '§2',
      '§3',
      '§4',
      '§5',
    ])
    expect(seed.description).toBe(
      'A posting is labeled VIOLATING if it matches any section below. Otherwise it is labeled ALLOWED. If the evidence is insufficient to decide, label it NEEDS_REVIEW.',
    )
    expect(seed.exceptions).toEqual([
      'Legitimate commission-only sales roles are ALLOWED if the compensation structure is stated plainly.',
      'Remote work alone is not a signal.',
      'Missing fields (no logo, no salary) are weak signals and must not be the sole basis for VIOLATING.',
    ])
    expect(seed.sections[4].rule).toContain(
      'On its own, §5 yields NEEDS_REVIEW, not VIOLATING, unless combined with another section.',
    )
  })
})
