import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
import { expect, it } from 'vitest'
import {
  draftFrom,
  posting,
  policySlug,
  quote,
} from '../scripts/policy-demo.mjs'

const base = process.env.GATEKEEPER_TEST_API_URL
const composeEnv = process.env.GATEKEEPER_TEST_COMPOSE_ENV
const project = process.env.GATEKEEPER_TEST_COMPOSE_PROJECT
const tokens = {
  publisher: process.env.GATEKEEPER_TEST_PUBLISHER,
  editor: process.env.GATEKEEPER_TEST_EDITOR,
  analyst: process.env.GATEKEEPER_TEST_ANALYST,
  reader: process.env.GATEKEEPER_TEST_READER,
} as const
type Role = keyof typeof tokens

function compose(...args: string[]) {
  if (!composeEnv || !project?.startsWith('gatekeeper-phase3'))
    throw new Error(
      'Recovery tests require an isolated gatekeeper-phase3 Compose project',
    )
  return execFileSync(
    'docker',
    [
      'compose',
      '--env-file',
      composeEnv,
      '-p',
      project,
      '-f',
      'docker-compose.yml',
      '-f',
      'tests/compose.integration.yml',
      ...args,
    ],
    { encoding: 'utf8', timeout: 30_000 },
  )
}

function sql(query: string) {
  return compose(
    'exec',
    '-T',
    'postgres',
    'psql',
    '-XAt',
    '-v',
    'ON_ERROR_STOP=1',
    '-U',
    'gatekeeper',
    '-d',
    'gatekeeper',
    '-c',
    query,
  ).trim()
}

async function request(
  path: string,
  status: number,
  opts: { method?: string; role?: Role | null; body?: unknown } = {},
) {
  const { method = 'GET', role = 'publisher', body } = opts
  const response = await fetch(new URL(path, base), {
    method,
    headers: {
      ...(role && { authorization: `Bearer ${tokens[role]}` }),
      'content-type': 'application/json',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  })
  const data = await response.json()
  expect(response.status, `${method} ${path}: ${JSON.stringify(data)}`).toBe(
    status,
  )
  return data
}

async function waitForJob(
  id: string,
  complete: (state: { status: string; finishedAt?: string }) => unknown = (
    state,
  ) => state.finishedAt,
) {
  const deadline = Date.now() + 30_000
  do {
    const state = await request(`/v1/classifications/${id}`, 200)
    if (complete(state)) return state
    await wait(150)
  } while (Date.now() < deadline)
  throw new Error('Classification did not reach the expected job state')
}

async function create(title: string, description?: string) {
  return request('/v1/postings', 201, {
    method: 'POST',
    role: 'analyst',
    body: posting(title, description),
  })
}

async function submit(
  id: string,
  key = randomUUID(),
  policyVersionId?: string,
) {
  return request(`/v1/postings/${id}/classifications`, 202, {
    method: 'POST',
    role: 'analyst',
    body: { key, policyVersionId },
  })
}

const runtime = it.skipIf(
  !base ||
    !composeEnv ||
    !project ||
    Object.values(tokens).some((token) => !token),
)

runtime(
  'protects reads, publisher actions and inference submissions and publishes the HTTP schema',
  async () => {
    const count = () =>
      sql(`SELECT count(*) FROM "ProcessingJob" WHERE kind = 'CLASSIFICATION'`)
    const before = count()
    await request('/v1/postings', 401, { role: null })
    await request('/v1/operations', 403, { role: 'reader' })
    await request('/v1/evaluations', 403, { role: 'reader' })
    await request('/v1/classifications/batch', 403, {
      method: 'POST',
      role: 'reader',
      body: {},
    })
    await request('/v1/backfills', 403, {
      method: 'POST',
      role: 'editor',
      body: {},
    })
    await request(`${policySlug}/v2/publish`, 403, {
      method: 'POST',
      role: 'editor',
      body: {},
    })
    await request('/v1/postings', 400, {
      method: 'POST',
      role: 'analyst',
      body: { ...posting('Invalid external data'), fraudulent: true },
    })
    await request('/v1/classifications/batch', 400, {
      method: 'POST',
      role: 'analyst',
      body: {
        key: randomUUID(),
        postingIds: Array.from({ length: 101 }, () => randomUUID()),
      },
    })
    expect(count()).toBe(before)
    const spec = await request('/v1/openapi.json', 200, { role: 'reader' })
    expect(spec).toMatchObject({
      openapi: '3.1.0',
      security: [{ bearerAuth: [] }],
    })
    for (const path of [
      '/v1/backfills',
      '/v1/postings/{id}/classifications',
      '/v1/classifications/{id}',
    ]) {
      expect(spec.paths[path]).toBeDefined()
    }
    expect(await request('/v1/evaluations', 200, { role: 'analyst' })).toEqual({
      items: [],
      next: null,
    })
    for (const service of ['api', 'worker', 'web']) {
      const check = compose(
        'exec',
        '-T',
        service,
        'node',
        '-e',
        `
      const fs = require('node:fs')
      const absent = ['GROQ_API_KEY','OPENAI_API_KEY'].every(k => !process.env[k])
      const protectedData = ['/repo/evaluation/datasets','/repo/evaluation/fixed-evaluation-ids.json','/repo/assignment'].every(p => !fs.existsSync(p))
      console.log(absent && protectedData ? 'isolated' : 'unexpected')
    `,
      )
      expect(check.trim()).toBe('isolated')
    }
  },
)

runtime(
  'coordinates provider reservations across connections and preserves live headroom',
  () => {
    const result = compose(
      'exec',
      '-T',
      '-w',
      '/repo/apps/worker',
      'worker',
      'node',
      '--input-type=module',
      '-e',
      `
    import assert from 'node:assert/strict'
    import { randomUUID } from 'node:crypto'
    import { providerCatalog } from '@gatekeeper/ai-harness'
    import { createDatabase } from '@gatekeeper/database'
    import { providerAdmission } from './dist/provider-admission.js'
    process.env.CLASSIFICATION_BUDGET_ID = randomUUID()
    process.env.CLASSIFICATION_OPENAI_CEILING_USD = '0.0004'
    process.env.CLASSIFICATION_GROQ_CEILING_USD = '0.00004'
    process.env.OPENAI_TOKENS_PER_MINUTE = '200'
    const clients = [createDatabase(process.env.DATABASE_URL), createDatabase(process.env.DATABASE_URL)]
    try {
      const prices = { openai: providerCatalog.openai.pricing, groq: providerCatalog.groq.pricing }
      const input = { provider: 'openai', inputTokenEstimate: 100, maxOutputTokens: 10, signal: AbortSignal.timeout(5000) }
      const admission = clients.map(providerAdmission)
      await assert.rejects(admission[0](prices, true, 5000)(input), { code: 'RATE_CAPACITY_EXCEEDED' })
      const outcomes = await Promise.allSettled(admission.map(reserve => reserve(prices, false, 5000)(input)))
      assert.equal(outcomes.filter(outcome => outcome.status === 'fulfilled').length, 1)
      assert.equal(outcomes.find(outcome => outcome.status === 'rejected').reason.code, 'BUDGET_EXHAUSTED')
      await admission[0](prices, false, 5000)({ ...input, provider: 'groq' })
      const restarted = providerAdmission(clients[1])
      await assert.rejects(restarted(prices, false, 5000)(input), { code: 'BUDGET_EXHAUSTED' })
      const reservations = await clients[0].providerReservation.findMany({ where: { budgetId: process.env.CLASSIFICATION_BUDGET_ID } })
      assert.equal(reservations.length, 2)
      console.log('shared reservations verified')
    } finally {
      await Promise.all(clients.map(client => client.$disconnect()))
    }
  `,
    )
    expect(result.trim()).toBe('shared reservations verified')
  },
)

runtime(
  'deduplicates concurrent single and batch submissions and verifies harness failures and retries',
  async () => {
    const row = await create(
      'Volume 50% operations',
      '<script>literal input</script>',
    )
    const found = await request('/v1/postings?q=50%25', 200, { role: 'reader' })
    expect(found.items).toHaveLength(1)
    expect(found.items[0]).toMatchObject({
      id: row.id,
      revision: { fields: { description: '<script>literal input</script>' } },
    })
    expect(
      await request(`/v1/postings/${row.id}/classifications/current`, 200),
    ).toEqual({ result: null })
    const key = randomUUID()
    const [one, two] = await Promise.all([
      submit(row.id, key),
      submit(row.id, key),
    ])
    expect(one).toEqual(two)
    await request(`/v1/postings/${row.id}/classifications`, 409, {
      method: 'POST',
      role: 'analyst',
      body: { key, policyVersionId: randomUUID() },
    })
    const testCases = [
      ['Fixture: invalid output', 'FAILED', 'INVALID_STRUCTURED_OUTPUT', 1],
      ['Fixture: fabricated evidence', 'FAILED', 'FABRICATED_EVIDENCE', 1],
      ['Fixture: retry once', 'SUCCEEDED', null, 2],
      ['Fixture: permanent failure', 'FAILED', 'PROVIDER_REJECTION', 1],
    ] as const
    const rows = await Promise.all(testCases.map(([title]) => create(title)))
    const batch = await request('/v1/classifications/batch', 202, {
      method: 'POST',
      role: 'analyst',
      body: {
        key: randomUUID(),
        postingIds: [row.id, ...rows.map(({ id }) => id)],
      },
    })
    expect(batch.jobIds).toContain(one.jobIds[0])
    const [single, ...jobs] = await Promise.all(
      [
        one.jobIds[0],
        ...batch.jobIds.filter((id: string) => id !== one.jobIds[0]),
      ].map((id) => waitForJob(id)),
    )
    expect(single).toMatchObject({
      status: 'SUCCEEDED',
      result: {
        output: {
          job_id: row.id,
          label: 'ALLOWED',
          policy_version: 'v1',
        },
      },
      attemptsMade: 1,
    })
    expect(single.attempts[0].trace.attempts[0]).toMatchObject({
      provider: 'mock',
      usage: { inputTokens: 100, outputTokens: 30 },
    })
    expect(single.attempts[0].trace.attempts[0]).not.toHaveProperty('decision')
    expect(
      await request(`/v1/postings/${row.id}/classifications/current`, 200),
    ).toMatchObject({ result: { id: single.result.id } })
    expect(
      (await request('/v1/postings?label=ALLOWED', 200)).items.map(
        ({ id }: { id: string }) => id,
      ),
    ).toContain(row.id)
    for (const [
      index,
      [, status, errorCode, attemptsMade],
    ] of testCases.entries()) {
      const job = jobs.find(
        ({ postingRevisionId }) =>
          postingRevisionId === rows[index].revision.id,
      )
      expect(job).toMatchObject({ status, errorCode, attemptsMade })
      if (status === 'FAILED') expect(job.result).toBeNull()
      if (attemptsMade === 2)
        expect(job.attempts[0].errorCode).toBe('TRANSPORT_FAILURE')
    }
    expect(await request(batch.statusUrl, 200)).toMatchObject({
      total: 5,
      completed: 2,
      failed: 3,
      pending: 0,
    })
    compose(
      'exec',
      '-T',
      '-w',
      '/repo/apps/worker',
      'worker',
      'node',
      '--input-type=module',
      '-e',
      `
    import { Queue } from 'bullmq'
    import { Redis } from 'ioredis'
    const redis = new Redis(process.env.REDIS_URL, { maxRetriesPerRequest: 1 })
    const queue = new Queue('classification-live', { connection: redis })
    await queue.add('classify-posting', {}, { jobId: process.argv[1], removeOnComplete: true })
    await queue.close()
    redis.disconnect()
  `,
      single.id,
    )
    await wait(1000)
    expect(
      sql(
        `SELECT count(*) FROM "ClassificationAttempt" WHERE "jobId" = '${single.id}'`,
      ),
    ).toBe('1')
    expect(
      sql(
        `SELECT count(*) FROM "ClassificationResult" WHERE "jobId" = '${single.id}'`,
      ),
    ).toBe('1')
  },
  45_000,
)

runtime(
  'recovers a queued database job after Redis outage and reclaims a dead worker lease',
  async () => {
    const duringOutage = await create('Redis outage fixture')
    let receipt
    compose('stop', 'redis')
    try {
      receipt = await submit(duringOutage.id)
      expect(await request(receipt.statusUrl, 200)).toMatchObject({
        total: 1,
        pending: 1,
      })
      // Reproduce the persisted dispatch marker from the gap immediately before Queue.add.
      sql(
        `UPDATE "ProcessingJob" SET status = 'QUEUED' WHERE id = '${receipt.jobIds[0]}'`,
      )
      expect(
        await request(`/v1/classifications/${receipt.jobIds[0]}`, 200),
      ).toMatchObject({ status: 'QUEUED', attemptsMade: 0 })
    } finally {
      compose('up', '-d', '--no-deps', 'redis')
    }
    expect(await waitForJob(receipt.jobIds[0])).toMatchObject({
      status: 'SUCCEEDED',
      attemptsMade: 1,
    })
    const interrupted = await create('Fixture: interrupted once')
    const recovery = await submit(interrupted.id)
    await waitForJob(recovery.jobIds[0], ({ status }) => status === 'RUNNING')
    compose('kill', '-s', 'SIGKILL', 'worker')
    compose('up', '-d', '--no-deps', 'worker')
    const saved = await waitForJob(recovery.jobIds[0])
    expect(saved).toMatchObject({
      status: 'SUCCEEDED',
      attemptsMade: 2,
      attempts: [{ errorCode: 'WORKER_LEASE_EXPIRED' }, { errorCode: null }],
    })
    expect(
      sql(
        `SELECT count(*) FROM "ClassificationResult" WHERE "jobId" = '${saved.id}'`,
      ),
    ).toBe('1')
  },
  65_000,
)

runtime(
  'recovers from a database result write failure and commits one immutable result',
  async () => {
    const row = await create('Result write failure fixture')
    sql(`
    CREATE OR REPLACE FUNCTION phase3_test_write_failure() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF NEW."postingRevisionId" = '${row.revision.id}' AND EXISTS (
        SELECT 1 FROM "ProcessingJob" WHERE id = NEW."jobId" AND "attemptsMade" = 1
      ) THEN RAISE EXCEPTION 'simulated write failure'; END IF;
      RETURN NEW;
    END $$;
    CREATE TRIGGER phase3_test_write_failure BEFORE INSERT ON "ClassificationResult"
      FOR EACH ROW EXECUTE FUNCTION phase3_test_write_failure();
  `)
    try {
      const submission = await submit(row.id)
      const outcome = await waitForJob(submission.jobIds[0])
      expect(outcome).toMatchObject({
        status: 'SUCCEEDED',
        attemptsMade: 2,
        attempts: [{ errorCode: 'WORKER_LEASE_EXPIRED' }, { errorCode: null }],
      })
      expect(
        sql(
          `SELECT count(*) FROM "ClassificationResult" WHERE "jobId" = '${outcome.id}'`,
        ),
      ).toBe('1')
    } finally {
      sql(
        'DROP TRIGGER phase3_test_write_failure ON "ClassificationResult"; DROP FUNCTION phase3_test_write_failure();',
      )
    }
  },
  45_000,
)

runtime(
  'publishes and pins snapshots atomically and preserves policy-specific decisions through backfill',
  async () => {
    const v1 = await request(`${policySlug}/active`, 200)
    expect(v1).toMatchObject({
      version: 'v1',
      outputRules: { reviewOnlySections: ['§5'] },
    })
    const example = await create(
      'Synthetic operations assistant',
      `🧪 ${quote}`,
    )
    const draft = draftFrom(v1, 'v2')
    let pinned
    let v2
    compose('stop', 'worker')
    try {
      pinned = await submit(example.id)
      expect(
        await request(`/v1/classifications/${pinned.jobIds[0]}`, 200),
      ).toMatchObject({ status: 'PENDING', policyVersionId: v1.id })
      await request(policySlug, 201, {
        method: 'POST',
        role: 'editor',
        body: draft,
      })
      const content = { ...draft }
      Reflect.deleteProperty(content, 'version')
      await request(`${policySlug}/v2`, 200, {
        method: 'PATCH',
        role: 'editor',
        body: { ...content, draftRevision: 1 },
      })
      await request(`${policySlug}/v2/publish`, 409, {
        method: 'POST',
        body: { draftRevision: 1 },
      })
      const publish = async () =>
        fetch(new URL(`${policySlug}/v2/publish`, base), {
          method: 'POST',
          signal: AbortSignal.timeout(10_000),
          headers: {
            authorization: `Bearer ${tokens.publisher}`,
            'content-type': 'application/json',
          },
          body: JSON.stringify({ draftRevision: 2 }),
        })
      const publications = await Promise.all([publish(), publish()])
      expect(publications.map(({ status }) => status).sort()).toEqual([
        200, 409,
      ])
      v2 = await publications.find(({ status }) => status === 200)!.json()
      expect(await request(`${policySlug}/active`, 200)).toEqual(v2)
      expect(v2).toMatchObject({
        version: 'v2',
        state: 'PUBLISHED',
        publishedBy: 'publisher',
      })
      expect(v2.contentHash).not.toBe(v1.contentHash)
      await request(`${policySlug}/v2`, 409, {
        method: 'PATCH',
        body: { ...content, draftRevision: 2 },
      })
      expect(
        await request(
          '/v1/policies/recruitment-fraud/compare?from=v1&to=v2',
          200,
        ),
      ).toMatchObject({ from: { id: v1.id }, to: { id: v2.id } })
    } finally {
      compose('up', '-d', '--no-deps', 'worker')
    }
    const previous = await waitForJob(pinned.jobIds[0])
    expect(
      await request(
        `/v1/postings/${example.id}/revisions/${previous.result.postingRevisionId}`,
        200,
      ),
    ).toMatchObject({ revision: { fields: { description: `🧪 ${quote}` } } })
    expect(previous).toMatchObject({
      policyVersionId: v1.id,
      result: { output: { label: 'ALLOWED', policy_version: 'v1' } },
    })
    expect(
      await request(`/v1/postings/${example.id}/classifications/current`, 200),
    ).toEqual({ result: null })
    const backfill = await request('/v1/backfills', 202, {
      method: 'POST',
      body: {
        key: randomUUID(),
        postingIds: [example.id],
        policyVersionId: v2.id,
        reason: 'Synthetic Phase 3 test',
      },
    })
    const reclassified = await waitForJob(backfill.jobIds[0])
    expect(reclassified).toMatchObject({
      policyVersionId: v2.id,
      result: {
        postingRevisionId: previous.result.postingRevisionId,
        output: {
          label: 'VIOLATING',
          policy_version: 'v2',
          policy_sections: ['§6'],
        },
        evidence: [
          {
            quote,
            locations: [
              { field: 'description', start: 3, end: 3 + quote.length },
            ],
          },
        ],
      },
    })
    expect(await request(backfill.statusUrl, 200)).toMatchObject({
      policyVersion: { id: v2.id, contentHash: v2.contentHash },
      total: 1,
      completed: 1,
      failed: 0,
    })
    const history = await request(
      `/v1/postings/${example.id}/classifications`,
      200,
    )
    expect(history.items.map(({ id }: { id: string }) => id).sort()).toEqual(
      [previous.result.id, reclassified.result.id].sort(),
    )
    expect(
      await request('/v1/postings?label=VIOLATING&section=%C2%A76', 200),
    ).toMatchObject({ items: [{ id: example.id }] })
    expect(await request('/v1/postings?section=%C2%A75', 200)).toEqual({
      items: [],
      next: null,
    })
    expect(await request('/v1/operations', 200)).toMatchObject({
      currentLabels: [{ label: 'VIOLATING', _count: 1 }],
    })
  },
  45_000,
)
