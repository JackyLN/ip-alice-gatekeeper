/* global fetch, AbortSignal */
import process from 'node:process'
import console from 'node:console'
import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { resolve } from 'node:path'
import { URL, fileURLToPath } from 'node:url'

export const quote =
  'After probation, you must subscribe to our paid jobs directory.'
export const policySlug = '/v1/policies/recruitment-fraud/versions'
export const demoReason =
  'Synthetic post-probation subscription policy demonstration.'

export function posting(title, description = '', sourceId = randomUUID()) {
  return {
    sourceId,
    fields: {
      title,
      description,
      location: '',
      department: '',
      salary_range: '',
      company_profile:
        'Example Studio is a synthetic employer for this demonstration.',
      requirements: '',
      benefits: '',
      telecommuting: '',
      has_company_logo: '',
      has_questions: '',
      employment_type: '',
      required_experience: '',
      required_education: '',
      industry: '',
      function: '',
    },
  }
}

export function draftFrom(v1, version) {
  return {
    version,
    title: 'Recruitment fraud policy with post-probation subscription rule',
    description: v1.description,
    exceptions: v1.exceptions,
    outputRules: v1.outputRules,
    sections: [
      ...v1.sections,
      {
        key: '§6',
        title: 'Mandatory paid subscriptions after probation',
        rule: `A posting is VIOLATING if it makes a paid jobs-directory subscription mandatory after probation. Example: "${quote}"`,
      },
    ],
  }
}

async function main() {
  const mode = process.argv[2] === '--live' ? 'live' : 'mock'
  if (mode === 'live' && process.env.GATEKEEPER_APPROVED_LIVE_DEMO !== '1')
    throw new Error('The live demo requires separately approved inference')
  const base = process.env.GATEKEEPER_API_URL
  const token = process.env.GATEKEEPER_PUBLISHER_TOKEN
  const version = process.env.GATEKEEPER_DEMO_POLICY_VERSION ?? 'v2'
  if (!base || !token)
    throw new Error('Set GATEKEEPER_API_URL and GATEKEEPER_PUBLISHER_TOKEN')
  const request = async (path, { method = 'GET', body } = {}) => {
    const response = await fetch(new URL(path, base), {
      method,
      signal: AbortSignal.timeout(10_000),
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    if (!response.ok)
      throw new Error(`${method} ${path} returned ${response.status}`)
    return response.json()
  }
  const { execution } = await request('/v1/operations')
  if (execution.mode !== mode)
    throw new Error('Demo mode differs from the configured API')
  const waitForJob = async (id) => {
    const end = Date.now() + (mode === 'mock' ? 30_000 : 420_000)
    while (Date.now() < end) {
      const state = await request(`/v1/classifications/${id}`)
      if (state.finishedAt) return state
      await delay(500)
    }
    throw new Error('Demo job did not finish before the polling deadline')
  }
  const v1 = await request(`${policySlug}/v1`)
  const example = await request('/v1/postings', {
    method: 'POST',
    body: posting('Synthetic operations assistant', quote),
  })
  const first = await request(`/v1/postings/${example.id}/classifications`, {
    method: 'POST',
    body: { key: randomUUID(), policyVersionId: v1.id },
  })
  const before = await waitForJob(first.jobIds[0])
  if (before.status !== 'SUCCEEDED')
    throw new Error(`First job failed with ${before.errorCode}`)
  const draft = await request(policySlug, {
    method: 'POST',
    body: draftFrom(v1, version),
  })
  const published = await request(`${policySlug}/${version}/publish`, {
    method: 'POST',
    body: { draftRevision: draft.draftRevision },
  })
  const backfill = await request('/v1/backfills', {
    method: 'POST',
    body: {
      key: randomUUID(),
      postingIds: [example.id],
      policyVersionId: published.id,
      reason: demoReason,
    },
  })
  const after = await waitForJob(backfill.jobIds[0])
  const history = await request(`/v1/postings/${example.id}/classifications`)
  const progress = await request(backfill.statusUrl)
  if (
    after.status !== 'SUCCEEDED' ||
    history.items.length !== 2 ||
    progress.completed !== 1
  )
    throw new Error(
      `Incomplete demonstration. Final job status ${after.status}, code ${after.errorCode}`,
    )
  if (
    mode === 'mock' &&
    (before.result.output.label !== 'ALLOWED' ||
      after.result.output.label !== 'VIOLATING')
  )
    throw new Error('Mock did not demonstrate the expected label change')
  console.log(
    JSON.stringify(
      {
        mode,
        postingId: example.id,
        progress: { total: progress.total, completed: progress.completed },
        history: history.items.map(({ policyVersion, output, evidence }) => ({
          policy: policyVersion.version,
          policyHash: policyVersion.contentHash,
          label: output.label,
          sections: output.policy_sections,
          evidence,
        })),
        attempts: [before, after].map(({ attempts }) =>
          attempts.map(({ trace }) => trace),
        ),
      },
      null,
      2,
    ),
  )
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main().catch((error) => {
    console.error(
      error instanceof Error ? error.message : 'Demonstration failed',
    )
    process.exitCode = 1
  })
}
