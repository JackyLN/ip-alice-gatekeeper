import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { parseEnv } from 'node:util'
import {
  diagnosticPromptVersion as prompt,
  providerCatalog,
  readLiveConfiguration,
} from '@gatekeeper/ai-harness'
import type { LabelingOutcome } from '@gatekeeper/ai-harness'
import { loadDevelopmentPostings, postingChecksums, sha256 } from './dataset.js'
import { loadDevelopmentPolicy } from './development-policy.js'
import {
  estimateTokens,
  reserveNano,
  runCheckpointed,
} from './checkpointed-inference.js'
import { verifyJournal } from './evaluation-journal.js'

const root = new URL('../datasets/', import.meta.url)
const manifestId =
  '66f3e4ab2a43606db3b6c37586acf3c1f7febdd1c66190048d494faa30aaa56d'
const read = (name: string) => readFile(new URL(name, root), 'utf8')
const approvedMaximumUsd = 0.1
const journal = fileURLToPath(new URL('phase-5-groq-resume.jsonl', root))
const variables = {
  LLM_STRATEGY: 'groq-only',
  GROQ_REASONING_EFFORT: 'low',
  GROQ_CONCURRENCY: '1',
  GROQ_REQUESTS_PER_MINUTE: '8',
  GROQ_TOKENS_PER_MINUTE: '8000',
  GROQ_MAX_OUTPUT_TOKENS: '1024',
  LLM_MAX_PRIMARY_ATTEMPTS: '1',
  LLM_MAX_INPUT_BYTES: '12000',
  LLM_DEADLINE_MS: '120000',
  LLM_REQUEST_TIMEOUT_MS: '30000',
}

async function main(command?: string, approval?: string, extra?: string) {
  if (
    extra ||
    !['--estimate', '--observations', '--resume'].includes(command ?? '') ||
    (command === '--resume'
      ? approval !== '--approved-usd=0.10'
      : approval !== undefined)
  )
    throw new Error(
      'Use --estimate, --observations, or --resume --approved-usd=0.10 after approval',
    )
  const [raw, manifestText, policy, pool] = await Promise.all([
    read('phase-2b-development-benchmark.jsonl'),
    read('phase-2b-preflight.json'),
    loadDevelopmentPolicy('v1'),
    loadDevelopmentPostings('model-selection'),
  ])
  const { manifestId: saved, ...manifest } = JSON.parse(manifestText)
  if (
    saved !== manifestId ||
    sha256(JSON.stringify(manifest)) !== manifestId ||
    manifest.comparison.splitChecksum !== postingChecksums.selection ||
    manifest.policyHash !== policy.contentHash
  )
    throw new Error('Changed development manifest')
  const rows = raw
    .trimEnd()
    .split('\n')
    .map((line) => JSON.parse(line))
  const selection = rows.findLast((row) => row.kind === 'prompt-selection')
  const metadata = rows.find((row) => row.kind === 'metadata')
  if (selection?.version !== prompt || metadata?.manifestId !== manifestId)
    throw new Error('Changed prompt selection')
  const ids = new Set<string>(manifest.comparison.jobIds)
  if (ids.size !== 75 || manifest.comparison.jobIds.length !== 75)
    throw new Error('Invalid comparison denominator')
  function recorded(strategy: string) {
    return new Set(
      rows
        .filter(
          (row) =>
            row.kind === 'outcome' &&
            row.strategy === strategy &&
            row.version === prompt &&
            row.outcome.trace.attempts.some(
              (attempt: { providerLatencyMs?: number }) =>
                attempt.providerLatencyMs !== undefined,
            ),
        )
        .map((row) => row.outcome.trace.jobId)
        .filter((id) => ids.has(id)),
    )
  }
  const groq = recorded('groq-only')
  if (groq.size !== 31 || recorded('openai-only').size !== 75)
    throw new Error('Phase 2B original observation counts differ')
  const byId = new Map(pool.map((p) => [p.jobId, p]))
  const postings = [...ids]
    .filter((id) => !groq.has(id))
    .map((id) => {
      const posting = byId.get(id)
      if (!posting) throw new Error('Selection row unavailable')
      return posting
    })
  const sourceFiles = [
    'evaluation/src/resume-development.ts',
    'evaluation/src/checkpointed-inference.ts',
    'evaluation/src/evaluation-journal.ts',
    'packages/ai-harness/src/prompt.ts',
    'packages/ai-harness/src/agent.ts',
    'packages/ai-harness/src/live-config.ts',
    'packages/ai-harness/src/openai-compatible.ts',
    'packages/ai-harness/src/validation.ts',
    'packages/contracts/src/core.ts',
    'pnpm-lock.yaml',
  ]
  const sourceHashes = Object.fromEntries(
    await Promise.all(
      sourceFiles.map(async (path) => [
        path,
        sha256(await readFile(new URL(`../../${path}`, import.meta.url))),
      ]),
    ),
  )
  const freeze = {
    version: 'phase-5-development-resume-1',
    manifestId,
    originalJournal: sha256(raw),
    sourceHashes,
    prompt,
    policyHash: policy.contentHash,
    profile: variables,
    pricing: providerCatalog.groq.pricing,
  }
  if (command === '--estimate') {
    const estimates = postings.map((posting) =>
      estimateTokens(posting, policy, prompt),
    )
    console.log(
      JSON.stringify(
        {
          pendingAtPhase2B: postings.length,
          inputTokenReservation: estimates.reduce((a, b) => a + b, 0),
          maximumUsd:
            estimates.reduce(
              (a, n) => a + reserveNano(n, 1024, providerCatalog.groq),
              0,
            ) / 1e9,
          proposalUsd: approvedMaximumUsd,
        },
        null,
        2,
      ),
    )
    return
  }
  if (command === '--observations') {
    const checkpoint = verifyJournal(
      await readFile(journal, 'utf8'),
      freeze,
      new Set(postings.map(({ jobId }) => jobId)),
    )
    const observations = [...checkpoint.completed.values()].map(
      ({ outcome, status, externalWaitMs }) => ({
        kind: 'outcome',
        stage: 'comparison',
        version: prompt,
        strategy: 'groq-only',
        outcome,
        externalWaitMs,
        headers: status ? [{ status, provider: 'groq', limits: {} }] : [],
      }),
    )
    for (const jobId of checkpoint.pending.keys()) {
      const outcome: LabelingOutcome = {
        state: 'failed',
        code: 'CANCELLED',
        trace: {
          executionId: 'unresolved-dispatch',
          jobId,
          promptVersion: prompt,
          policySnapshot: {
            id: policy.id,
            version: policy.version,
            contentHash: policy.contentHash,
          },
          attempts: [],
          latencyMs: 0,
        },
      }
      observations.push({
        kind: 'outcome',
        stage: 'comparison',
        version: prompt,
        strategy: 'groq-only',
        outcome,
        headers: [],
        externalWaitMs: undefined,
      })
    }
    return { observations, unresolvedIds: new Set(checkpoint.pending.keys()) }
  }
  const env = parseEnv(
    await readFile(new URL('../../.env', import.meta.url), 'utf8'),
  )
  const config = readLiveConfiguration({
    ...variables,
    GROQ_API_KEY: env.GROQ_API_KEY,
  })
  console.log(
    JSON.stringify(
      await runCheckpointed({
        path: journal,
        freeze,
        postings,
        config,
        prompt,
        policy,
        ceilingUsd: approvedMaximumUsd,
      }),
      null,
      2,
    ),
  )
}

export async function resumedObservations() {
  return main('--observations')
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  await main(...process.argv.slice(2)).catch(() => {
    console.error(
      'Development continuation stopped. Review the private checkpoint and scope before retrying.',
    )
    process.exitCode = 1
  })
}
