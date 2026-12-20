/* global fetch, AbortSignal */
import process from 'node:process'
import console from 'node:console'
import { URL } from 'node:url'
import { setTimeout as sleep } from 'node:timers/promises'
import { posting, quote } from './policy-demo.mjs'

async function seed() {
  const base = new URL(process.env.GATEKEEPER_DEMO_ORIGIN ?? '')
  const actor = process.env.GATEKEEPER_DEMO_ACTOR
  const password = process.env.GATEKEEPER_DEMO_ACCESS_KEY
  const secure =
    base.protocol === 'https:' ||
    (base.protocol === 'http:' && base.hostname === '127.0.0.1')
  if (!secure || base.href !== `${base.origin}/` || !actor || !password) {
    throw new Error('Set the demo origin, analyst actor and access key')
  }
  let cookie
  const request = async (path, body) => {
    const response = await fetch(new URL(path, base), {
      method: body ? 'POST' : 'GET',
      headers: {
        origin: base.origin,
        'content-type': 'application/json',
        ...(cookie && { cookie }),
      },
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
      body: body && JSON.stringify(body),
    })
    if (!response.ok)
      throw new Error(`Demo request failed with HTTP ${response.status}`)
    return response
  }
  const login = await request('/api/session', { actor, password })
  cookie = login.headers.get('set-cookie')?.split(';', 1)[0]
  if (!cookie?.startsWith('gatekeeper_session='))
    throw new Error('Demo sign-in returned no session')
  const workspace = async (route, body) =>
    (await request(`/api/workspace/${route}`, body)).json()
  const { execution } = await workspace('execution')
  if (execution.mode !== 'mock')
    throw new Error('Demo seeding requires mock inference')
  const policy = await workspace('policies/recruitment-fraud/versions/v1')
  const fixtures = [
    posting(
      'Synthetic operations assistant',
      quote,
      'gatekeeper-demo-subscription-v1',
    ),
    posting(
      'Synthetic office assistant',
      'Maintain office records and schedule meetings.',
      'gatekeeper-demo-office-v1',
    ),
  ]
  const keys = [
    '71824568-46e5-4c32-ad89-47cafbd8606f',
    'dc9cf510-49b5-476a-bad6-2a507ade6a87',
  ]
  for (const [index, fixture] of fixtures.entries()) {
    const created = await workspace('postings', fixture)
    const receipt = await workspace(`postings/${created.id}/classifications`, {
      key: keys[index],
      policyVersionId: policy.id,
      expectedMode: 'mock',
    })
    const deadline = Date.now() + 25_000
    let complete = false
    while (Date.now() < deadline) {
      const job = await workspace(`classifications/${receipt.jobIds[0]}`)
      if (job.status === 'FAILED')
        throw new Error('Synthetic classification failed')
      if (job.status === 'SUCCEEDED') {
        complete = true
        break
      }
      await sleep(500)
    }
    if (!complete) throw new Error('Synthetic classification timed out')
  }
  console.log('Two synthetic postings and their mock v1 decisions are ready.')
}

try {
  await seed()
} catch {
  console.error(
    'Demo seeding failed. Check workspace access, v1, mock mode and worker readiness.',
  )
  process.exitCode = 1
}
