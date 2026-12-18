import { writeFile } from 'node:fs/promises'
import { parseArgs } from 'node:util'
import {
  buildPrompt,
  preflightBudget,
  providerCatalog,
  tokenReservation,
  promptVersion,
} from '@gatekeeper/ai-harness'
import {
  loadDevelopmentPostings,
  postingChecksums,
  sha256,
  source,
} from './dataset.js'
import { loadDevelopmentPolicy } from './development-policy.js'

const seed = 'gatekeeper-phase-2b-development-v1'

const policyCue =
  /\b(?:starter kit|background check|wire transfer|gift cards?|reship(?:ping)?|bank details|equipment fee|pay to apply|commission[- ]only|work from home|no experience|training fee|personal e-?mail)\b/iu

async function stratifiedIds(
  purpose: 'prompt-development' | 'model-selection',
  counts: readonly [number, number],
) {
  const split = purpose === 'prompt-development' ? 'development' : 'selection'
  const [rows, policy] = await Promise.all([
    loadDevelopmentPostings(purpose),
    loadDevelopmentPolicy('v1'),
  ])
  const candidates = rows
    .filter(
      (posting) =>
        tokenReservation(
          Buffer.byteLength(JSON.stringify(buildPrompt(posting, policy))),
        ) +
          preflightBudget.maxOutputTokens <=
        8000,
    )
    .map(({ jobId, fields }) => ({
      jobId,
      hash: sha256(`${seed}:${split}:${jobId}`),
      cue: policyCue.test(
        [
          fields.title,
          fields.description,
          fields.requirements,
          fields.benefits,
        ].join(' '),
      ),
    }))
    .sort((a, b) => a.hash.localeCompare(b.hash))
  const cueCases = candidates.filter(({ cue }) => cue).slice(0, counts[1])
  const chosen = new Set(cueCases.map(({ jobId }) => jobId))
  const remaining = candidates.filter(({ jobId }) => !chosen.has(jobId))
  const selected = [
    ...cueCases,
    ...remaining.slice(0, counts[0] + counts[1] - cueCases.length),
  ]
  if (selected.length !== counts[0] + counts[1])
    throw new Error('Insufficient eligible development cases')

  const jobIds = selected
    .sort((a, b) =>
      sha256(`${seed}:mixed:${a.jobId}`).localeCompare(
        sha256(`${seed}:mixed:${b.jobId}`),
      ),
    )
    .map(({ jobId }) => jobId)
  return { jobIds, cueCount: selected.filter(({ cue }) => cue).length }
}

const { values } = parseArgs({ options: { output: { type: 'string' } } })
const [pilot, comparison, policy] = await Promise.all([
  stratifiedIds('prompt-development', [9, 6]),
  stratifiedIds('model-selection', [45, 30]),
  loadDevelopmentPolicy('v1'),
])
if (
  new Set([...pilot.jobIds, ...comparison.jobIds]).size !==
  pilot.jobIds.length + comparison.jobIds.length
)
  throw new Error('Experiment samples overlap')
const body = {
  phase: '2B-preflight',
  seed,
  datasetRevision: source.revision,
  policyHash: policy.contentHash,
  promptVersion,
  pilot: {
    splitChecksum: postingChecksums.development,
    count: pilot.jobIds.length,
    ...pilot,
  },
  comparison: {
    splitChecksum: postingChecksums.selection,
    count: comparison.jobIds.length,
    ...comparison,
  },
  pricing: {
    groq: providerCatalog.groq.pricing,
    openai: providerCatalog.openai.pricing,
  },
  planningAssumptions: {
    inputTokens: 1600,
    outputTokens: 400,
    reviewRate: 0.25,
    paidRunApproved: false,
  },
  preflightBudget,
  sampleDesign: { pilotCueTarget: 6, comparisonCueTarget: 30, usesGold: false },
}
const json =
  JSON.stringify(
    { manifestId: sha256(JSON.stringify(body)), ...body },
    null,
    2,
  ) + '\n'
if (values.output)
  await writeFile(values.output, json, { mode: 0o600, flag: 'wx' })
else process.stdout.write(json)
