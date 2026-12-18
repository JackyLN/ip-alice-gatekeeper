import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import {
  postingFields,
  sourcePostingSchema,
  type SourcePosting,
} from '@gatekeeper/contracts'
import { parse } from 'csv-parse/sync'

export const source = {
  name: 'victor/real-or-fake-fake-jobposting-prediction',
  revision: 'a751f55136a26da3c36e26aa207a9e187ca24b45',
  checksum: '59253295129d8b6a27607f9904f7d4ddf4dbb0ee35e079c7eb51b58b5e62bf60',
  fixedIdChecksum:
    'e4a1ba8a5b0d64235cf106a363ad85edadbfe3ee902beb07935b07d8bed52fd4',
  encoding: 'UTF-8 (strict)',
  developmentPoolChecksum:
    'ef55f661e2dec063604a708c990d7310145df9ee9ef4be4fcdcb92c055eafa73',
} as const

export const sha256 = (value: string | Uint8Array) =>
  createHash('sha256').update(value).digest('hex')

export async function loadFixedIds() {
  const ids: unknown = JSON.parse(
    await readFile(
      new URL('../fixed-evaluation-ids.json', import.meta.url),
      'utf8',
    ),
  )
  if (
    !Array.isArray(ids) ||
    ids.length !== 400 ||
    ids.some(
      (id, index) =>
        !Number.isSafeInteger(id) ||
        id < 1 ||
        (index > 0 && id <= ids[index - 1]),
    ) ||
    sha256(ids.join('\n') + '\n') !== source.fixedIdChecksum
  ) {
    throw new Error('Fixed ID manifest failed canonical integrity checks')
  }
  return new Set(ids.map(String))
}

export const purposes = [
  'prompt-development',
  'few-shot',
  'model-selection',
  'fine-tuning',
  'router-optimization',
  'validation',
] as const
export type Purpose = (typeof purposes)[number]

export function assertDevelopmentIds(
  ids: Iterable<string>,
  fixedIds: ReadonlySet<string>,
) {
  for (const id of ids) {
    if (fixedIds.has(id))
      throw new Error('Fixed evaluation ID in development input')
  }
}

type DevelopmentRow = {
  posting: SourcePosting
  gold: 0 | 1
  fingerprint: string
}
const count = (total: number, fraud: number) => ({
  total,
  fraud,
  legitimate: total - fraud,
})
const seed = 'gatekeeper-emscad-v1'
const splitNames = ['development', 'selection', 'validation'] as const

function developmentSubsets(
  rows: DevelopmentRow[],
  officialFingerprints: ReadonlySet<string>,
) {
  const groups = new Map<string, DevelopmentRow[]>()
  let excludedExactHoldoutDuplicates = 0
  for (const row of rows) {
    if (officialFingerprints.has(row.fingerprint)) {
      excludedExactHoldoutDuplicates++
      continue
    }
    const group = groups.get(row.fingerprint) ?? []
    group.push(row)
    groups.set(row.fingerprint, group)
  }
  const ordered = [...groups.values()]
    .map((group) => ({
      group,
      rank: sha256(`${seed}:${group[0]!.fingerprint}`),
    }))
    .sort((a, b) => a.rank.localeCompare(b.rank, 'en'))
  const eligible = ordered.flatMap(({ group }) => group)
  const totals = [
    eligible.filter(({ gold }) => gold === 0).length,
    eligible.filter(({ gold }) => gold === 1).length,
  ]
  const targets = [0.6, 0.2, 0.2].map((ratio) =>
    totals.map((total) => total * ratio),
  )
  const counts = [
    [0, 0],
    [0, 0],
    [0, 0],
  ]
  const splits = splitNames.map((): DevelopmentRow[] => [])
  for (const { group } of ordered) {
    const chooseScore = (index: number) =>
      group.reduce(
        (value, row) =>
          value +
          (targets[index]![row.gold]! - counts[index]![row.gold]!) /
            Math.max(1, targets[index]![row.gold]!),
        0,
      )
    let chosen = 0
    for (let i = 1; i < splits.length; i++) {
      if (chooseScore(i) > chooseScore(chosen)) chosen = i
    }
    splits[chosen]!.push(...group)
    for (const { gold } of group) counts[chosen]![gold]!++
  }
  return {
    seed,
    excludedExactHoldoutDuplicates,
    splits: Object.fromEntries(
      splitNames.map((name, index) => [name, splits[index]!]),
    ),
  }
}

export async function loadDataset(bytes: Uint8Array) {
  if (sha256(bytes) !== source.checksum)
    throw new Error('Dataset checksum differs from the pinned revision')
  const fixedIds = await loadFixedIds()
  const raw = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  const required = ['job_id', ...postingFields, 'fraudulent']
  const records = parse(raw, {
    columns: (headers: string[]) => {
      if (
        headers.length !== required.length ||
        required.some((field) => !headers.includes(field))
      ) {
        throw new Error('Dataset schema does not match the pinned fields')
      }
      return headers
    },
    bom: true,
  }) as Record<string, string>[]
  const ids = new Set<string>()
  const dev: DevelopmentRow[] = []
  const officialFingerprints = new Set<string>()
  const fingerprints = new Set<string>()
  const emptyFields = Object.fromEntries(
    postingFields.map((field) => [field, 0]),
  ) as Record<(typeof postingFields)[number], number>
  let officialTotal = 0
  let officialFraud = 0
  let devFraud = 0
  let fieldsWithNewlines = 0
  for (const row of records) {
    const { job_id: jobId, fraudulent } = row
    if (
      !jobId ||
      ids.has(jobId) ||
      (fraudulent !== '0' && fraudulent !== '1')
    ) {
      throw new Error(
        'Dataset contains a missing or duplicate ID or invalid label',
      )
    }
    ids.add(jobId)
    const fields = Object.fromEntries(
      postingFields.map((field) => {
        const value = row[field]!
        if (value === '') emptyFields[field]++
        if (/[\r\n]/u.test(value)) fieldsWithNewlines++
        return [field, value]
      }),
    )
    const posting = sourcePostingSchema.parse({ jobId, fields })
    const fingerprint = sha256(JSON.stringify(posting.fields))
    fingerprints.add(fingerprint)
    const gold = fraudulent === '1' ? 1 : 0
    if (fixedIds.has(jobId)) {
      officialTotal++
      officialFraud += gold
      officialFingerprints.add(fingerprint)
    } else {
      devFraud += gold
      dev.push({ posting, gold, fingerprint })
    }
  }
  if (
    officialTotal !== 400 ||
    officialFraud !== 100 ||
    dev.length !== 17480 ||
    devFraud !== 766
  ) {
    throw new Error('Dataset partition counts do not match the assignment')
  }
  assertDevelopmentIds(
    dev.map(({ posting }) => posting.jobId),
    fixedIds,
  )
  const { splits, ...splitConfig } = developmentSubsets(
    dev,
    officialFingerprints,
  )
  const manifest = {
    source: {
      ...source,
      file: 'fake_job_postings.csv',
      fields: required,
      fraudLabel: 'fraudulent=1',
    },
    sourceCounts: count(ids.size, officialFraud + devFraud),
    officialCounts: count(officialTotal, officialFraud),
    developmentCounts: count(dev.length, devFraud),
    overlappingIds: 0,
    emptyFields,
    fieldsWithNewlines,
    exactDuplicateRowsBeyondFirst: ids.size - fingerprints.size,
    developmentSplits: {
      ...splitConfig,
      ...Object.fromEntries(
        Object.entries(splits).map(([split, members]) => [
          split,
          count(
            members.length,
            members.filter(({ gold }) => gold === 1).length,
          ),
        ]),
      ),
    },
  }
  return { dev, splits, manifest }
}

export function parseDevelopmentPostings(
  data: string,
  fixedIds: ReadonlySet<string>,
) {
  const postings = data
    .trimEnd()
    .split('\n')
    .map((line) => sourcePostingSchema.parse(JSON.parse(line)))
  assertDevelopmentIds(
    postings.map(({ jobId }) => jobId),
    fixedIds,
  )
  if (new Set(postings.map(({ jobId }) => jobId)).size !== postings.length) {
    throw new Error('Duplicate development posting ID')
  }
  return postings
}

export const purposeSplit = {
  'prompt-development': 'development',
  'few-shot': 'development',
  'fine-tuning': 'development',
  'model-selection': 'selection',
  'router-optimization': 'selection',
  validation: 'validation',
} as const satisfies Record<Purpose, (typeof splitNames)[number]>

const splitChecksums = {
  development:
    'f7b95bf34fecb911dd7b08a2a5c8b47a6f31683a175676c947a6c5eef620a5bb',
  selection: 'c2bf5e45b33eb93d091ef19fc8fdad968a0cd9711ffc019af60b5d9599ebc1e7',
  validation:
    '2f8dd31422cc70b472d4dca5ecb7f68bf4262c02509de746325ea7baab13cc7a',
}

export const postingChecksums = {
  ...splitChecksums,
  pool: source.developmentPoolChecksum,
} as const

export async function loadDevelopmentPostings(purpose: Purpose) {
  if (!Object.hasOwn(purposeSplit, purpose))
    throw new Error('Unknown development data purpose')
  const split = purposeSplit[purpose]
  const url = new URL(`../datasets/dev/${split}.jsonl`, import.meta.url)
  const [data, fixedIds] = await Promise.all([
    readFile(url, 'utf8'),
    loadFixedIds(),
  ])
  if (sha256(data) !== postingChecksums[split]) {
    throw new Error(
      'Development experiment corpus differs from the pinned export',
    )
  }
  return parseDevelopmentPostings(data, fixedIds)
}
