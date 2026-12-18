import { randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { quote } from '../scripts/policy-demo.mjs'

const enabled = process.env.GATEKEEPER_APPROVED_LIVE_APP === '1'
const artifacts =
  process.env.GATEKEEPER_LIVE_ARTIFACTS ?? 'test-results/phase5-live'
const password = process.env.GATEKEEPER_TEST_WEB_PUBLISHER
test.skip(
  !enabled || !password,
  'Requires separately approved local live application run',
)

async function submit(page: Page, button: string, confirmation: string) {
  await page.getByRole('button', { name: button, exact: true }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Live inference')
  await dialog.getByRole('button', { name: confirmation, exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Submission progress' }),
  ).toBeVisible()
  await expect(page).toHaveURL(/\/processing\/submission\//u)
  return page.url().split('/').at(-1)!
}

test('records live browser, worker and policy-adaptation observations', async ({
  page,
}) => {
  test.setTimeout(960_000)
  await mkdir(artifacts, { recursive: true, mode: 0o700 })
  const capture = (name: string) =>
    page.screenshot({ path: `${artifacts}/${name}.png` })
  const responses: Promise<boolean>[] = []
  page.on('response', (response) => {
    if (!new URL(response.url()).pathname.startsWith('/api/')) return
    responses.push(
      response
        .text()
        .then((text) =>
          /"apiKey"|OPENAI_API_KEY|GROQ_API_KEY|Authorization: Bearer/iu.test(
            text,
          ),
        )
        .catch(() => false),
    )
  })
  await page.goto('/sign-in')
  await page.getByLabel('Account').fill('publisher')
  await page.getByLabel('Access key').fill(password!)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByText('Live inference', { exact: true })).toBeVisible()
  const profile = await (
    await page.request.get('/api/workspace/execution')
  ).json()
  const policy = await (
    await page.request.get(
      '/api/workspace/policies/recruitment-fraud/versions/active',
    )
  ).json()
  expect(policy.version).toBe('v1')
  expect(profile.execution).toMatchObject({
    mode: 'live',
    strategy: 'openai-only',
    prompt: 'recruitment-labeling-2',
    openaiEffort: 'low',
  })
  const name = `Phase 5 synthetic ${randomUUID().slice(0, 8)}`
  async function add(title: string, description: string) {
    await page.goto('/workspace/postings/new')
    await page.getByLabel('Source ID').fill(randomUUID())
    await page.getByLabel('Title', { exact: true }).fill(title)
    await page
      .getByLabel('Company profile')
      .fill(
        'Cedarbridge Studio is a synthetic training employer. Its staff produce training materials for librarians.',
      )
    await page.getByLabel('Description').fill(description)
    await page.getByRole('button', { name: 'Save posting' }).click()
    await expect(page).toHaveURL(/\/postings\/[a-f0-9-]{36}$/u)
    await expect(
      page.getByRole('heading', { name: title, exact: true }),
    ).toBeVisible()
    return page.url().split('/').at(-1)!
  }
  async function outcome(receiptId: string) {
    const receiptPath = `/api/workspace/submissions/${receiptId}`
    await expect
      .poll(
        async () =>
          (await (await page.request.get(receiptPath)).json()).pending,
        {
          timeout: 180_000,
          intervals: [1000, 2500, 5000],
        },
      )
      .toBe(0)
    const result = await (await page.request.get(receiptPath)).json()
    const jobs = await Promise.all(
      result.jobs.map(async ({ id }: { id: string }) => {
        const res = await page.request.get(
          `/api/workspace/classifications/${id}`,
        )
        return res.json()
      }),
    )
    await expect(
      page.getByText('Completed', { exact: true }).first(),
    ).toBeVisible({ timeout: 15_000 })
    return { receiptId, jobs }
  }

  const id = await add(
    `${name} subscription`,
    `Apply through the marketplace. Applicants pay nothing to apply or start work. The following requirement applies only to existing employees who have already completed paid probation. ${quote}`,
  )
  const first = await outcome(
    await submit(page, 'Classify posting', 'Submit classification'),
  )
  await capture('01-single-complete')
  await add(
    `${name} assistant`,
    'Apply through the marketplace to prepare library training materials.',
  )
  await page.goto(`/workspace/postings?${new URLSearchParams({ q: name })}`)
  await expect(page.getByRole('row')).toHaveCount(3)
  await page
    .getByRole('checkbox', { name: 'Select all postings on this page' })
    .check()
  const batch = await outcome(
    await submit(page, 'Classify selected (2)', 'Submit classification'),
  )

  await capture('02-batch-complete')
  await page.goto('/workspace/policies/recruitment-fraud/new')
  const version = `live-demo-${randomUUID().slice(0, 8)}`
  await page.getByLabel('Version name').fill(version)
  await page.getByRole('button', { name: 'Add section' }).click()
  await page.getByLabel('Section ID').last().fill('§6')
  await page
    .getByLabel('Section title')
    .last()
    .fill('Mandatory paid subscriptions after probation')
  await page
    .getByLabel('Rule', { exact: true })
    .last()
    .fill(
      `A posting is VIOLATING if it makes a paid jobs-directory subscription mandatory after probation. Example: "${quote}"`,
    )
  await page.getByRole('button', { name: 'Save draft' }).click()
  await expect(page).toHaveURL(new RegExp(`/${version}$`, 'u'))
  await page.getByRole('button', { name: 'Publish version' }).click()
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Publish version' })
    .click()
  await expect(page.getByRole('link', { name: 'Start backfill' })).toBeVisible()
  await capture('03-published-policy')
  await page.getByRole('link', { name: 'Start backfill' }).click()
  await page.getByLabel('Posting IDs').fill(id)
  await page
    .getByLabel('Reason')
    .fill('Approved synthetic live policy adaptation verification')
  const second = await outcome(
    await submit(page, 'Review backfill', 'Start backfill'),
  )
  await capture('04-backfill-complete')
  const history = await (
    await page.request.get(`/api/workspace/postings/${id}/classifications`)
  ).json()
  await page.goto(`/workspace/postings/${id}?decision=${second.jobs[0].id}`)
  const heading = page.getByRole('heading', { name: `${name} subscription` })
  await expect(heading).toBeVisible()
  let highlights: string[] = []
  if (second.jobs[0].result?.evidence.length) {
    await expect(page.locator('.source-pane mark').first()).toBeVisible()
    highlights = await page.locator('.source-pane mark').allTextContents()
  }
  await capture('05-evidence-and-history')
  const summarize = ({
    receiptId,
    jobs,
  }: Awaited<ReturnType<typeof outcome>>) => ({
    receiptId,
    jobs: jobs.map((job) => ({
      id: job.id,
      status: job.status,
      errorCode: job.errorCode,
      policy: job.policyVersion,
      configurationId: job.configurationId,
      postingRevisionId: job.postingRevisionId,
      finishedAt: job.finishedAt,
      updatedAt: job.updatedAt,
      createdAt: job.createdAt,
      attempts: job.attempts,
      output: job.result?.output,
      evidence: job.result?.evidence,
    })),
  })
  await writeFile(
    `${artifacts}/observations.json`,
    JSON.stringify(
      {
        first: summarize(first),
        batch: summarize(batch),
        second: summarize(second),
        history: history.items.map(
          ({ id, policyVersion }: { id: string; policyVersion: unknown }) => ({
            id,
            policyVersion,
          }),
        ),
        highlights,
        mode: profile.execution.mode,
      },
      null,
      2,
    ),
    { mode: 0o600 },
  )
  expect(batch.jobs.map(({ id }: { id: string }) => id)).toContain(
    first.jobs[0].id,
  )
  expect((await Promise.all(responses)).some(Boolean)).toBe(false)
  // Retain the observed outcome even if model interpretation differs from the expectation.
  expect(
    history.items
      .map(
        ({ policyVersion }: { policyVersion: { version: string } }) =>
          policyVersion.version,
      )
      .sort(),
  ).toEqual(['v1', version].sort())
})
