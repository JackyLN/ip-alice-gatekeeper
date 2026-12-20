import { fileURLToPath } from 'node:url'
import { readFile, realpath, stat } from 'node:fs/promises'
import { basename, dirname, isAbsolute, relative, sep } from 'node:path'
import { parseEnv } from 'node:util'
import {
  buildPrompt,
  diagnosticPromptVersion,
  providerCatalog,
  readLiveConfiguration,
  tokenReservation,
} from '@gatekeeper/ai-harness'
import {
  classificationWireSchema,
  postingFields,
  sourcePostingSchema,
} from '@gatekeeper/contracts'
import { parse } from 'csv-parse/sync'
import { loadFixedIds, sha256, source } from './dataset.js'
import { loadDevelopmentPolicy } from './development-policy.js'
import { firstAttemptSettings as settings } from './first-attempt-profile.js'
import { reserveNano, runCheckpointed } from './checkpointed-inference.js'

const root = new URL('../../', import.meta.url)
const prompt = diagnosticPromptVersion
const frozenSources = [
  'pnpm-lock.yaml',
  'evaluation/src/official-benchmark.ts',
  'evaluation/src/official-score.ts',
  'evaluation/src/first-attempt-profile.ts',
  'evaluation/src/checkpointed-inference.ts',
  'evaluation/src/evaluation-journal.ts',
  'evaluation/src/dataset.ts',
  'evaluation/src/development-policy.ts',
  'packages/ai-harness/src/agent.ts',
  'packages/ai-harness/src/live-config.ts',
  'packages/ai-harness/src/openai-compatible.ts',
  'packages/ai-harness/src/provider.ts',
  'packages/ai-harness/src/prompt.ts',
  'packages/ai-harness/src/validation.ts',
  'packages/ai-harness/src/inference-budget.ts',
  'packages/contracts/src/core.ts',
  'packages/contracts/src/index.ts',
  'packages/contracts/src/backend.ts',
  'packages/ai-harness/src/index.ts',
  'packages/ai-harness/src/posting-risk.ts',
  'packages/ai-harness/src/worker-profile.ts',
  'policies/recruitment-fraud-v1.json',
  'policies/recruitment-fraud-v1-output-rules.json',
]
const runtimeModules = [
  'evaluation/dist/official-benchmark.js',
  'evaluation/dist/official-score.js',
  'evaluation/dist/first-attempt-profile.js',
  'evaluation/dist/checkpointed-inference.js',
  'evaluation/dist/evaluation-journal.js',
  'evaluation/dist/dataset.js',
  'evaluation/dist/development-policy.js',
  'packages/contracts/dist/core.js',
  'packages/contracts/dist/index.js',
  'packages/contracts/dist/backend.js',
  'packages/ai-harness/dist/index.js',
  'packages/ai-harness/dist/posting-risk.js',
  'packages/ai-harness/dist/worker-profile.js',
  ...[
    'agent',
    'live-config',
    'openai-compatible',
    'provider',
    'prompt',
    'validation',
    'inference-budget',
  ].map((module) => `packages/ai-harness/dist/${module}.js`),
]

async function hashes(files: string[]) {
  return Object.fromEntries(
    await Promise.all(
      files.map(async (file) => [
        file,
        sha256(await readFile(new URL(file, root))),
      ]),
    ),
  )
}

async function configuration() {
  const policy = await loadDevelopmentPolicy('v1')
  // Use a synthetic empty request to pin the serialized prompt and its contract.
  const promptHash = sha256(
    JSON.stringify(
      buildPrompt({ jobId: 'freeze-synthetic', fields: {} }, policy, prompt),
    ),
  )
  const [sourceHashes, buildHashes] = await Promise.all([
    hashes(frozenSources),
    hashes(runtimeModules),
  ])
  return {
    version: 'gatekeeper-official-1',
    runner: 'gatekeeper-checkpointed-evaluation-1',
    scorer: 'gatekeeper-historical-fraud-score-1',
    nodeVersion: process.versions.node,
    status: 'final' as const,
    selectionBasis: {
      candidate: 'OpenAI-only, low effort and strict evidence',
      liveApplication:
        'Three OpenAI Sol jobs validated, including a policy-version backfill',
      developmentComparison: '57 of 75 paired at the Groq quota checkpoint',
      independentValidation:
        '24 of 24 first attempts validated; historical fraud 1 of 8 definitive and 6 of 8 triaged',
      productionCandidate:
        'Review-plus-fallback replay, pending independent and live validation',
    },
    dataset: {
      name: source.name,
      revision: source.revision,
      csvSha256: source.checksum,
      canonicalIdsSha256: source.fixedIdChecksum,
      size: 400,
    },
    policy,
    policyContentSha256: sha256(
      JSON.stringify({
        title: policy.title,
        description: policy.description,
        exceptions: policy.exceptions,
        sections: policy.sections,
      }),
    ),
    harness:
      'Gatekeeper task-specific labeling harness, content-addressed by source and build hashes',
    prompt: { version: prompt, sha256: promptHash },
    schema: {
      version: 'classification-seven-field-1',
      sha256: sha256(JSON.stringify(classificationWireSchema)),
    },
    sourceHashes,
    buildHashes,
    parameters: settings,
    provider: providerCatalog.openai,
    routing: 'disabled',
    structuredOutput: {
      mode: 'json-schema',
      strict: true,
      outputTokenParameter: 'max_completion_tokens',
    },
    retry:
      'one dispatch per posting, no retry or reassignment after an uncertain checkpoint',
    evidence:
      'strict exact substring in one allowlisted source field with UTF-16 offsets',
    fields: postingFields,
    metrics: {
      binaryPositive: 'VIOLATING',
      precision: 'TP / (TP + FP), undefined when denominator is zero',
      recall: 'TP / (TP + FN), undefined when denominator is zero',
      f1: '2TP / (2TP + FP + FN), undefined when denominator is zero',
      unresolvedDispatch:
        'FAILED with unknown usage, full reservation, no repeat',
      inputCapFailure:
        'FAILED and retained in the denominator with no provider usage',
      reviewAndFailure: 'separate matrix columns and no binary positive',
      coverage: '(ALLOWED + VIOLATING) / 400',
      triage: 'VIOLATING plus NEEDS_REVIEW',
      latency:
        'nearest-rank p50/p95, measured wall time and admission wait reported separately',
      cost: 'usage-priced sum over attempts / 400 * 1000; missing usage and reserved cost disclosed',
    },
    spending: {
      currency: 'USD',
      expectedUsd: 1.47,
      expectedBasis:
        '400 times pooled observed usage-priced mean on 75 selection and 24 independent validation postings; excludes discounts',
      proposedCeilingUsd: 15,
      inputReservation:
        'Serialized UTF-8 prompt bytes plus 512 tokens; maximum 12,512',
      outputReservation:
        '1,024 billed completion tokens including any reasoning tokens',
    },
    maxReservedUsd:
      (400 *
        reserveNano(tokenReservation(12000), 1024, providerCatalog.openai)) /
      1e9,
  }
}

async function readOfficial(csvPath: string) {
  const data = await readFile(csvPath)
  if (sha256(data) !== source.checksum)
    throw new Error('CSV fingerprint mismatch')
  const allowed = await loadFixedIds()
  const records = parse(
    new TextDecoder('utf-8', { fatal: true }).decode(data),
    { bom: true, columns: true },
  ) as Record<string, string>[]
  const postings = records
    .filter(({ job_id }) => job_id && allowed.has(job_id))
    .map(({ job_id, ...record }) =>
      sourcePostingSchema.parse({
        jobId: job_id,
        fields: Object.fromEntries(
          postingFields.map((field) => [field, record[field]]),
        ),
      }),
    )
    .sort((a, b) => Number(a.jobId) - Number(b.jobId))
  if (
    postings.length !== 400 ||
    new Set(postings.map(({ jobId }) => jobId)).size !== allowed.size
  )
    throw new Error('Fixed dataset membership mismatch')
  return postings
}

async function main() {
  const [command, ...args] = process.argv.slice(2)
  if ((command === '--freeze' || command === '--draft') && !args.length) {
    const config = await configuration()
    console.log(
      JSON.stringify(
        command === '--draft' ? { ...config, status: 'provisional' } : config,
        null,
        2,
      ),
    )
    return
  }
  if (command === '--verify-freeze' && args.length === 1) {
    const bytes = await readFile(args[0]!)
    if (
      JSON.stringify(JSON.parse(bytes.toString('utf8'))) !==
      JSON.stringify(await configuration())
    )
      throw new Error('Official freeze differs from the built configuration')
    console.log(JSON.stringify({ status: 'verified', sha256: sha256(bytes) }))
    return
  }
  const [path, digest, approval, csv, output] = args
  if (
    command !== '--execute' ||
    args.length !== 5 ||
    !path ||
    !digest ||
    !csv ||
    !output ||
    !isAbsolute(output) ||
    !/^official-[a-z0-9-]+\.jsonl$/u.test(basename(output)) ||
    !approval?.startsWith('--approved-usd=') ||
    process.env.GATEKEEPER_OFFICIAL_APPROVED !== digest
  )
    throw new Error(
      'An approved final freeze digest, private input and budget are required',
    )
  const outputDirectory = await realpath(dirname(output))
  const fromRepository = relative(fileURLToPath(root), outputDirectory)
  if (
    !(fromRepository === '..' || fromRepository.startsWith(`..${sep}`)) ||
    ((await stat(outputDirectory)).mode & 0o077) !== 0
  )
    throw new Error(
      'Use an owner-only checkpoint directory outside the repository',
    )
  const bytes = await readFile(path)
  if (sha256(bytes) !== digest) throw new Error('Freeze file digest mismatch')
  const approved: unknown = JSON.parse(bytes.toString('utf8'))
  const built = await configuration()
  if (JSON.stringify(approved) !== JSON.stringify(built))
    throw new Error(
      'Official freeze is provisional or differs from the built configuration',
    )
  const ceilingUsd = Number(approval.slice('--approved-usd='.length))
  if (
    !Number.isFinite(ceilingUsd) ||
    ceilingUsd <= 0 ||
    ceilingUsd > built.spending.proposedCeilingUsd
  )
    throw new Error('Invalid approved ceiling')
  const env = parseEnv(await readFile(new URL('.env', root), 'utf8'))
  const config = readLiveConfiguration({
    ...settings,
    OPENAI_API_KEY: env.OPENAI_API_KEY,
  })
  const postings = await readOfficial(csv)
  const result = await runCheckpointed({
    path: output,
    freeze: { digest, approved, ceilingUsd },
    postings,
    config,
    prompt,
    policy: built.policy,
    ceilingUsd,
  })
  console.log(JSON.stringify(result))
}

await main().catch(() => {
  console.error(
    'Official run declined or stopped. Verify the final freeze, approval and private checkpoint.',
  )
  process.exitCode = 1
})
