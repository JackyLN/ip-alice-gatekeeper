import { writeFile } from 'node:fs/promises'
import { parseArgs } from 'node:util'
import type { ModelProvider } from '@gatekeeper/ai-harness'
import { createLabelingAgent, promptVersion } from '@gatekeeper/ai-harness'
import {
  assertDevelopmentIds,
  loadDevelopmentPostings,
  loadFixedIds,
  postingChecksums,
  purposeSplit,
  purposes,
  sha256,
  source,
  type Purpose,
} from './dataset.js'
import { loadDevelopmentPolicy } from './development-policy.js'

const budget = {
  maxAttempts: 2,
  deadlineMs: 5000,
  requestTimeoutMs: 2000,
  maxOutputTokens: 512,
  maxInputBytes: 65536,
  retryBaseMs: 50,
  retryMaxMs: 100,
}

const mock: ModelProvider = {
  identity: { provider: 'mock', model: 'deterministic-review-v1' },
  capabilities: { structuredOutput: 'json-schema', maxOutputTokens: 512 },
  async generate({ messages }) {
    const { job_id } = JSON.parse(
      messages.find(({ role }) => role === 'user')!.content,
    )
    const { version } = JSON.parse(
      messages
        .find(({ role }) => role === 'system')!
        .content.split('\n')
        .at(-1)!,
    )
    return {
      text: JSON.stringify({
        job_id,
        label: 'NEEDS_REVIEW',
        policy_sections: [],
        evidence: [],
        rationale:
          'The deterministic mock does not assess the posting. An analyst would need to review it.',
        confidence: 0,
        policy_version: version,
      }),
      finishReason: 'stop',
    }
  },
}

async function run() {
  const { values } = parseArgs({
    options: {
      help: { type: 'boolean' },
      purpose: { type: 'string', default: 'prompt-development' },
      'job-id': { type: 'string' },
      limit: { type: 'string' },
      policy: { type: 'string', default: 'v1' },
      provider: { type: 'string', default: 'mock' },
      model: { type: 'string', default: 'deterministic-review-v1' },
      output: { type: 'string' },
    },
  })
  if (values.help) {
    console.log(
      'pnpm --silent label:dev [--purpose PURPOSE] [--job-id ID | --limit N] [--policy v1] [--provider mock] [--model deterministic-review-v1] [--output PATH]',
    )
    return
  }
  const purpose = values.purpose as Purpose
  const id = values['job-id']
  if (!purposes.includes(purpose))
    throw new Error('Select an approved development purpose')
  if (
    id !== undefined &&
    (!/^[1-9]\d*$/u.test(id) || values.limit !== undefined)
  ) {
    throw new Error('Use one canonical --job-id or a subset --limit')
  }
  const limit = Number(values.limit ?? '1')
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 1000)
    throw new Error('Limit must be between 1 and 1000')
  if (
    values.provider !== mock.identity.provider ||
    values.model !== mock.identity.model
  ) {
    throw new Error(
      'Phase 2A CLI accepts only the deterministic mock provider and model',
    )
  }
  if (id) assertDevelopmentIds([id], await loadFixedIds())
  const [rows, policy] = await Promise.all([
    loadDevelopmentPostings(purpose),
    loadDevelopmentPolicy(values.policy),
  ])
  const selected = id
    ? rows.filter(({ jobId }) => jobId === id)
    : rows.slice(0, limit)
  if (!selected.length)
    throw new Error('Posting is absent from the checked development subset')

  const agent = createLabelingAgent({
    provider: mock,
    budget,
    async resolvePolicy() {
      return policy
    },
  })
  const config = {
    provider: mock.identity.provider,
    model: mock.identity.model,
    budget,
    promptVersion,
    policySnapshot: policy.contentHash,
    datasetRevision: source.revision,
    purpose,
    splitChecksum: postingChecksums[purposeSplit[purpose]],
  }
  const outcomes = []
  for (const posting of selected) {
    outcomes.push(
      await agent.classify({ posting, policySnapshotId: policy.id }),
    )
  }
  const json =
    JSON.stringify(
      { configurationId: sha256(JSON.stringify(config)), config, outcomes },
      null,
      2,
    ) + '\n'
  if (values.output)
    await writeFile(values.output, json, { mode: 0o600, flag: 'wx' })
  else process.stdout.write(json)
  if (outcomes.some(({ state }) => state === 'failed')) process.exitCode = 1
}

try {
  await run()
} catch (error) {
  console.error(
    error instanceof Error ? error.message : 'Development execution failed',
  )
  process.exitCode = 1
}
