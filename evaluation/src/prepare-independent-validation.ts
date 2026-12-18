import { readFile, readdir, writeFile } from 'node:fs/promises'
import {
  diagnosticPromptVersion,
  providerCatalog,
} from '@gatekeeper/ai-harness'
import { estimateTokens, reserveNano } from './checkpointed-inference.js'
import {
  loadDevelopmentPostings,
  postingChecksums,
  sha256,
  source,
} from './dataset.js'
import { loadDevelopmentPolicy } from './development-policy.js'

const root = new URL('../datasets/', import.meta.url)
const read = (path: string) => readFile(new URL(path, root), 'utf8')
const seed = 'gatekeeper-phase5-independent-validation-v1'
const cap = 12000 + 512
const quotas = [16, 8] as const
const names = (await readdir(root))
  .filter((name) => /^(?:phase-2b-|phase-5-groq-resume).*\.jsonl$/u.test(name))
  .sort()
if (!names.includes('phase-2b-development-benchmark.jsonl'))
  throw new Error('Missing development exposure journal')
const existingManifest = JSON.parse(await read('phase-2b-preflight.json'))
const exposed = new Set<string>([
  ...existingManifest.pilot.jobIds,
  ...existingManifest.comparison.jobIds,
])
const priorValidation = new Set<string>()
for (const name of names) {
  for (const line of (await read(name)).trimEnd().split('\n')) {
    const row = JSON.parse(line)
    const id = row.outcome?.trace?.jobId ?? row.postingId ?? row.jobId
    if (typeof id === 'string') exposed.add(id)
    if (row.kind === 'validation-manifest') {
      for (const id of row.jobIds) {
        exposed.add(id)
        priorValidation.add(id)
      }
    }
  }
}
if (priorValidation.size !== 20)
  throw new Error('Missing frozen validation exposure')
const [postings, policy, goldFile] = await Promise.all([
  loadDevelopmentPostings('validation'),
  loadDevelopmentPolicy('v1'),
  read('development-gold/validation.jsonl'),
])
const gold = new Map<string, 0 | 1>()
for (const line of goldFile.trimEnd().split('\n')) {
  const row = JSON.parse(line)
  if (
    typeof row.jobId !== 'string' ||
    gold.has(row.jobId) ||
    (row.gold !== 0 && row.gold !== 1)
  )
    throw new Error('Invalid development validation gold')
  gold.set(row.jobId, row.gold)
}
if (
  gold.size !== postings.length ||
  postings.some(({ jobId }) => !gold.has(jobId))
)
  throw new Error('Development validation gold membership mismatch')
const fingerprint = ({ fields }: (typeof postings)[number]) =>
  sha256(JSON.stringify(fields))
const excluded = new Set(
  postings.filter(({ jobId }) => exposed.has(jobId)).map(fingerprint),
)
const candidates = postings
  .map((posting) => ({
    posting,
    fingerprint: fingerprint(posting),
    gold: gold.get(posting.jobId)!,
  }))
  .filter((row) => !excluded.has(row.fingerprint))
const groups = Map.groupBy(candidates, (row) => row.fingerprint)
const unique = [...groups.values()].flatMap((rows) =>
  new Set(rows.map(({ gold }) => gold)).size === 1
    ? rows
        .toSorted((a, b) => Number(a.posting.jobId) - Number(b.posting.jobId))
        .slice(0, 1)
    : [],
)
const sorted = unique
  .map((row) => ({ ...row, rank: sha256(`${seed}:${row.fingerprint}`) }))
  .sort((a, b) => a.rank.localeCompare(b.rank, 'en'))
const selected = ([0, 1] as const).flatMap((label) =>
  sorted.filter((row) => row.gold === label).slice(0, quotas[label]),
)
if (selected.length !== 24)
  throw new Error('Insufficient independent development members')
const estimates = selected.map(({ posting }) =>
  estimateTokens(posting, policy, diagnosticPromptVersion),
)
const admitted = estimates.filter((estimate) => estimate <= cap)
const manifest = {
  version: seed,
  sourceRevision: source.revision,
  validationChecksum: postingChecksums.validation,
  goldChecksum: sha256(goldFile),
  policyHash: policy.contentHash,
  promptVersion: diagnosticPromptVersion,
  counts: { historicalLegitimate: quotas[0], historicalFraud: quotas[1] },
  postingIds: selected
    .map(({ posting }) => posting.jobId)
    .sort((a, b) => Number(a) - Number(b)),
}
const serialized = JSON.stringify(manifest, null, 2) + '\n'
const output = new URL('phase-5-independent-validation-manifest.json', root)
try {
  await writeFile(output, serialized, { flag: 'wx', mode: 0o600 })
} catch (error) {
  if (
    (error as NodeJS.ErrnoException).code !== 'EEXIST' ||
    (await readFile(output, 'utf8')) !== serialized
  )
    throw error
}
console.log(
  JSON.stringify(
    {
      manifestSha256: sha256(serialized),
      counts: manifest.counts,
      deduplicatedEligible: unique.length,
      excludedExposureGroups: excluded.size,
      priorValidationCount: priorValidation.size,
      priorValidationFraud: [...priorValidation].filter(
        (id) => gold.get(id) === 1,
      ).length,
      expectedCalls: admitted.length,
      overInputCap: estimates.length - admitted.length,
      reservedUsd:
        admitted.reduce(
          (total, estimate) =>
            total + reserveNano(estimate, 1024, providerCatalog.openai),
          0,
        ) / 1e9,
    },
    null,
    2,
  ),
)
