import { setTimeout as delay } from 'node:timers/promises'
import { expect, it } from 'vitest'

const base = process.env.GATEKEEPER_TEST_API_URL
if (!base) throw new Error('Set GATEKEEPER_TEST_API_URL to the integration API')
const request = (path: string, options?: RequestInit) =>
  fetch(new URL(path, base), { ...options, signal: AbortSignal.timeout(5000) })

it('reports real service readiness, the active policy and consistent dataset counts', async () => {
  expect(await (await request('/health')).json()).toEqual({ status: 'ok' })
  expect(await (await request('/ready')).json()).toEqual({
    status: 'ready',
    checks: { database: true, redis: true },
  })
  const policy = await (await request('/policies/active')).json()
  expect(policy).toMatchObject({
    version: 'v1',
    title: 'RECRUITMENT FRAUD POLICY, V1',
  })
  expect(policy.sections).toHaveLength(5)
  const dataset = await (await request('/dataset/summary')).json()
  if (process.env.GATEKEEPER_TEST_EXPECT_DATASET === '1') {
    expect(dataset).toMatchObject({
      postings: 17480,
      revisions: 17480,
      imports: [{ count: 17480 }],
    })
  } else {
    expect(dataset).toMatchObject({
      postings: expect.any(Number),
      revisions: expect.any(Number),
    })
  }
})

it.each([
  ['success', 'SUCCEEDED', 1, null],
  ['retry', 'SUCCEEDED', 2, null],
  ['failure', 'FAILED', 3, 'SMOKE_SIMULATED_FAILURE'],
])(
  'consumes and persists the %s smoke outcome',
  async (outcome, status, attemptsMade, errorCode) => {
    const submission = await request('/internal/smoke/jobs', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ outcome }),
    })
    expect(submission.status).toBe(202)
    const { statusUrl } = await submission.json()
    const deadline = Date.now() + 10_000
    do {
      const response = await request(statusUrl)
      expect(response.ok).toBe(true)
      const snapshot = await response.json()
      if (snapshot.finishedAt) {
        expect(snapshot).toMatchObject({
          kind: 'INFRASTRUCTURE_SMOKE',
          status,
          attemptsMade,
          errorCode,
        })
        return
      }
      await delay(200)
    } while (Date.now() < deadline)
    throw new Error('Smoke job did not reach a terminal state')
  },
)
