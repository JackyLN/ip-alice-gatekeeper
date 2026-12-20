import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { parseEnv } from 'node:util'
import {
  diagnosticPromptVersion as prompt,
  providerCatalog,
  readLiveConfiguration,
} from '@gatekeeper/ai-harness'
import { runCheckpointed } from './checkpointed-inference.js'
import { loadDevelopmentPostings, postingChecksums, sha256 } from './dataset.js'
import { loadDevelopmentPolicy } from './development-policy.js'
import { verifyJournal } from './evaluation-journal.js'
import { firstAttemptSettings } from './first-attempt-profile.js'

const root = new URL('../datasets/', import.meta.url)
const read = (path: string) => readFile(new URL(path, root), 'utf8')
const manifestDigest =
  '1635d35e90a3eb1d37fdea9f743bc3702eb3685c528b8060f4e2946eb32b7dc1'
const journal = 'phase-5-independent-validation.jsonl'
const ceilingUsd = 0.85

async function main() {
  const args = process.argv.slice(2).join(' ')
  if (args !== '--execute --approved-usd=0.85' && args !== '--score')
    throw new Error('Specify approved execution or offline scoring')
  const [text, corpus, policy] = await Promise.all([
    read('phase-5-independent-validation-manifest.json'),
    loadDevelopmentPostings('validation'),
    loadDevelopmentPolicy('v1'),
  ])
  if (sha256(text) !== manifestDigest)
    throw new Error('Independent validation manifest drift')
  const manifest = JSON.parse(text)
  const ids = new Set<string>(manifest.postingIds)
  const postings = corpus
    .filter(({ jobId }) => ids.has(jobId))
    .sort((a, b) => Number(a.jobId) - Number(b.jobId))
  if (
    ids.size !== 24 ||
    postings.length !== 24 ||
    manifest.validationChecksum !== postingChecksums.validation ||
    manifest.policyHash !== policy.contentHash ||
    manifest.promptVersion !== prompt
  )
    throw new Error('Independent validation configuration mismatch')
  const lockedFiles = [
    'evaluation/src/run-independent-validation.ts',
    'evaluation/src/checkpointed-inference.ts',
    'evaluation/src/evaluation-journal.ts',
    'evaluation/src/first-attempt-profile.ts',
    'packages/ai-harness/src/prompt.ts',
    'packages/ai-harness/src/agent.ts',
    'packages/ai-harness/src/openai-compatible.ts',
    'packages/ai-harness/src/live-config.ts',
    'packages/ai-harness/src/validation.ts',
    'packages/contracts/src/core.ts',
    'pnpm-lock.yaml',
  ]
  const fingerprints = Object.fromEntries(
    await Promise.all(
      lockedFiles.map(async (name) => [
        name,
        sha256(await readFile(new URL(`../../${name}`, import.meta.url))),
      ]),
    ),
  )
  const freeze = {
    version: 'independent-development-validation-1',
    manifestDigest,
    policyHash: policy.contentHash,
    prompt,
    provider: providerCatalog.openai,
    settings: firstAttemptSettings,
    ceilingUsd,
    fingerprints,
  }
  if (args.startsWith('--execute')) {
    const env = parseEnv(
      await readFile(new URL('../../.env', import.meta.url), 'utf8'),
    )
    const config = readLiveConfiguration({
      ...firstAttemptSettings,
      OPENAI_API_KEY: env.OPENAI_API_KEY,
    })
    console.log(
      JSON.stringify(
        await runCheckpointed({
          path: fileURLToPath(new URL(journal, root)),
          freeze,
          postings,
          config,
          prompt,
          policy,
          ceilingUsd,
        }),
        null,
        2,
      ),
    )
    return
  }
  const state = verifyJournal(await read(journal), freeze, ids)
  const goldText = await read('development-gold/validation.jsonl')
  if (sha256(goldText) !== manifest.goldChecksum)
    throw new Error('Validation gold drift')
  const truth = new Map<string, 0 | 1>(
    goldText
      .trimEnd()
      .split('\n')
      .map((line) => {
        const { jobId, gold } = JSON.parse(line)
        return [jobId, gold]
      }),
  )
  const matrix = {
    fraud: {
      ALLOWED: 0,
      VIOLATING: 0,
      NEEDS_REVIEW: 0,
      FAILED: 0,
      NOT_STARTED: 0,
    },
    legitimate: {
      ALLOWED: 0,
      VIOLATING: 0,
      NEEDS_REVIEW: 0,
      FAILED: 0,
      NOT_STARTED: 0,
    },
  }
  for (const { jobId } of postings) {
    const gold = truth.get(jobId)
    if (gold !== 0 && gold !== 1) throw new Error('Missing validation gold')
    const saved = state.completed.get(jobId)?.outcome
    const label =
      saved?.state === 'classified'
        ? saved.decision.label
        : saved || state.pending.has(jobId)
          ? 'FAILED'
          : 'NOT_STARTED'
    matrix[gold ? 'fraud' : 'legitimate'][label]++
  }
  const f = matrix.fraud,
    l = matrix.legitimate
  const tp = f.VIOLATING,
    fp = l.VIOLATING,
    fn = 8 - tp
  const attempts = [...state.completed.values()]
    .flatMap(({ outcome }) => outcome.trace.attempts)
    .filter(({ providerLatencyMs }) => providerLatencyMs !== undefined)
  const percentile = (values: number[], p: number) =>
    values.toSorted((a, b) => a - b)[Math.ceil(p * values.length) - 1] ?? null
  const latencies = attempts.map(({ providerLatencyMs }) => providerLatencyMs!)
  const priced = attempts.reduce(
    (sum, { cost }) => sum + (cost.status === 'estimated' ? cost.usd : 0),
    0,
  )
  console.log(
    JSON.stringify(
      {
        manifestDigest,
        matrix,
        completed: state.completed.size,
        unresolved: state.pending.size,
        unstarted: f.NOT_STARTED + l.NOT_STARTED,
        precision: tp + fp ? tp / (tp + fp) : null,
        recall: tp / 8,
        f1: (2 * tp) / (2 * tp + fp + fn),
        reviewRate: (f.NEEDS_REVIEW + l.NEEDS_REVIEW) / 24,
        fraudTriageRecall: (tp + f.NEEDS_REVIEW) / 8,
        legitimateReview: l.NEEDS_REVIEW,
        technicalFailures: f.FAILED + l.FAILED,
        evidenceFailures: attempts.filter(
          ({ error }) => error === 'FABRICATED_EVIDENCE',
        ).length,
        providerMs: {
          p50: percentile(latencies, 0.5),
          p95: percentile(latencies, 0.95),
        },
        tokens: Object.fromEntries(
          (['inputTokens', 'outputTokens', 'reasoningTokens'] as const).map(
            (key) => [
              key,
              {
                total: attempts.reduce(
                  (sum, { usage }) => sum + (usage[key] ?? 0),
                  0,
                ),
                reports: attempts.filter(
                  ({ usage }) => usage[key] !== undefined,
                ).length,
              },
            ],
          ),
        ),
        usagePricedUsd: priced,
        usdPerThousand: (priced * 1000) / 24,
        reservedUsd: state.reservedNano / 1e9,
        missingUsage:
          state.pending.size +
          attempts.filter(({ cost }) => cost.status === 'unavailable').length,
      },
      null,
      2,
    ),
  )
}

await main().catch(() => {
  console.error(
    'Independent validation stopped. Check scope, configuration and the private journal.',
  )
  process.exitCode = 1
})
