import { randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import type { APIRequestContext, Page } from '@playwright/test'
import { workspaceEvaluationReportsSchema } from '../packages/contracts/dist/evaluation-reports.js'
import { posting, quote } from '../scripts/policy-demo.mjs'

const publisher = process.env.GATEKEEPER_TEST_WEB_PUBLISHER
const reader = process.env.GATEKEEPER_TEST_WEB_READER
const base = process.env.GATEKEEPER_TEST_API_URL
const token = process.env.GATEKEEPER_TEST_PUBLISHER
const output = 'test-results/phase4-screenshots'
test.skip(
  !publisher || !reader || !base || !token,
  'Requires isolated mock Compose suite',
)

async function signIn(page: Page, actor: string, password: string) {
  await page.goto('/sign-in')
  await page.getByLabel('Account').fill(actor)
  await page.getByLabel('Access key').fill(password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page).toHaveURL(/\/workspace$/u)
}
async function screenshot(page: Page, name: string) {
  await mkdir(output, { recursive: true })
  await page.screenshot({
    path: `${output}/${name}.png`,
    animations: 'disabled',
    fullPage: name === '04-evidence-375' || name === '07-policy-editor-1440',
  })
}
async function capturePhase6(page: Page, name: string) {
  const directory = 'test-results/phase6-screenshots'
  await mkdir(directory, { recursive: true })
  const viewport = page.viewportSize()
  for (const width of [1440, 1280, 768, 375]) {
    await page.setViewportSize({ width, height: 960 })
    await page.evaluate(() => {
      window.scrollTo(0, 0)
      document.querySelector('.analyst-workspace')?.scrollTo(0, 0)
    })
    await noOverflow(page)
    await page.mouse.move(0, 0)
    await page.screenshot({
      path: `${directory}/${name}-${width}.png`,
      animations: 'disabled',
      fullPage: true,
    })
  }
  if (viewport) await page.setViewportSize(viewport)
}
async function noOverflow(page: Page) {
  await expect
    .poll(() =>
      page.evaluate(() => {
        const workspace = document.querySelector('.analyst-workspace')
        const width = Math.max(
          document.documentElement.scrollWidth,
          workspace
            ? workspace.scrollWidth + workspace.getBoundingClientRect().left
            : 0,
        )
        if (width <= innerWidth) return []
        const offenders = [
          ...document.querySelectorAll(
            'main, section, form, label, select, input, .table-scroll',
          ),
        ]
          .filter(
            (element) =>
              element.getBoundingClientRect().right + scrollX >
                innerWidth + 1 && !element.closest('table'),
          )
          .map(
            (element) =>
              `${element.tagName}.${element.className || element.getAttribute('name') || ''}`,
          )
        return [`${width}px at ${innerWidth}px`, ...offenders]
      }),
    )
    .toEqual([])
}
async function direct(
  request: APIRequestContext,
  route: string,
  data?: unknown,
) {
  const result = await request.fetch(new URL(`/v1/${route}`, base).href, {
    method: data ? 'POST' : 'GET',
    data,
    headers: { authorization: `Bearer ${token}` },
  })
  expect(result.ok(), await result.text()).toBe(true)
  return result.json()
}

test('authenticates, expires an invalid session, enforces roles and rejects cross-origin writes', async ({
  page,
}) => {
  await page.goto('/workspace')
  await expect(page).toHaveURL(/sign-in/u)
  await page.getByLabel('Account').fill('reader')
  await page.getByLabel('Access key').fill('invalid')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.locator('.notice[role=alert]')).toContainText(
    'Incorrect account',
  )
  await signIn(page, 'reader', reader!)
  await expect(
    page
      .getByRole('navigation', { name: 'Primary navigation' })
      .getByText('Evaluation'),
  ).toHaveCount(0)
  const cookies = await page.context().cookies()
  expect(
    cookies.find(({ name }) => name === 'gatekeeper_session'),
  ).toMatchObject({ httpOnly: true, sameSite: 'Strict' })
  expect(await page.evaluate(() => document.cookie)).not.toContain(
    'gatekeeper_session',
  )
  expect(await page.evaluate(() => localStorage.length)).toBe(0)
  const origin = new URL(page.url()).origin
  const route = '/api/workspace/policies/recruitment-fraud/versions/v1/publish'
  const forbidden = await page.request.post(route, {
    headers: { origin },
    data: { draftRevision: 1 },
  })
  expect(forbidden.status()).toBe(403)
  const csrf = await page.request.post(route, {
    headers: { origin: 'https://other.example' },
    data: { draftRevision: 1 },
  })
  expect(await csrf.json()).toMatchObject({
    message: 'Request origin rejected',
  })
  await page.locator('.session-menu summary').click()
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page).toHaveURL(/sign-in/u)
  expect((await page.request.get('/api/workspace/me')).status()).toBe(401)
  await page
    .context()
    .addCookies([
      { name: 'gatekeeper_session', value: 'bad.value', url: origin },
    ])
  await page.goto('/workspace')
  await expect(page).toHaveURL(/sign-in/u)
})

test('investigates exact evidence, publishes a revised draft and follows backfill and processing', async ({
  page,
  request,
}) => {
  test.setTimeout(150_000)
  await page.setViewportSize({ width: 1440, height: 960 })
  const source = await direct(
    request,
    'postings',
    posting(
      'Browser policy investigation',
      `🧪 ${quote}\n<script>original source text</script>`,
    ),
  )
  const second = await direct(
    request,
    'postings',
    posting(
      'Browser policy investigation assistant',
      'Secondary browser batch fixture.',
    ),
  )
  const review = await direct(
    request,
    'postings',
    posting('Fixture: incomplete employer profile'),
  )
  const v1 = await direct(request, 'policies/recruitment-fraud/versions/v1')
  const reviewReceipt = await direct(
    request,
    `postings/${review.id}/classifications`,
    { key: randomUUID() },
  )
  await expect
    .poll(
      async () =>
        (await direct(request, `classifications/${reviewReceipt.jobIds[0]}`))
          .status,
    )
    .toBe('SUCCEEDED')

  await page.goto('/sign-in')
  await expect(
    page.getByRole('heading', { name: 'Sign in to Gatekeeper' }),
  ).toBeVisible()
  await screenshot(page, '01-login-1440')
  await signIn(page, 'publisher', publisher!)
  await expect(page.getByText('Mock inference', { exact: true })).toBeVisible()
  await expect(
    page.getByRole('heading', { name: 'Recent processing' }),
  ).toBeVisible()
  await expect(page.getByRole('link', { name: /Active policy/u })).toBeVisible()
  await screenshot(page, '02-overview-1440')
  await expect(
    page.getByRole('heading', { name: 'Live provider usage' }),
  ).toBeVisible()
  await expect(
    page.getByText('No live worker attempts have been recorded.'),
  ).toBeVisible()
  await expect(
    page.getByRole('table').first().getByRole('row').nth(1),
  ).toBeVisible()
  await capturePhase6(page, 'overview')
  const wrongMode = await page.request.post(
    `/api/workspace/postings/${source.id}/classifications`,
    {
      headers: { origin: new URL(page.url()).origin },
      data: { key: randomUUID(), expectedMode: 'live' },
    },
  )
  expect(wrongMode.status()).toBe(409)
  expect(
    (await direct(request, `processing-jobs?postingId=${source.id}`)).items,
  ).toHaveLength(0)
  const nav = page.getByRole('navigation', { name: 'Primary navigation' })
  await nav.getByRole('link', { name: 'Review Queue' }).click()
  await expect(
    page.getByRole('link', {
      name: 'Fixture: incomplete employer profile',
      exact: true,
    }),
  ).toBeVisible()
  await expect(
    page.getByText('The synthetic employer profile is incomplete.'),
  ).toBeVisible()
  await screenshot(page, '05-review-1440')
  await capturePhase6(page, 'review-queue')

  await nav.getByRole('link', { name: 'Job Postings' }).click()
  await expect(
    page.getByRole('heading', { name: 'Job Postings' }),
  ).toBeVisible()
  await expect(page.getByRole('table')).toBeVisible()
  await page
    .getByRole('textbox', { name: 'Search' })
    .fill('Browser policy investigation')
  await page.getByLabel('Decision').selectOption('UNCLASSIFIED')
  await page.getByRole('button', { name: 'Apply filters' }).click()
  await expect(page).toHaveURL(/q=Browser\+policy\+investigation/u)
  await expect(page.getByRole('textbox', { name: 'Search' })).toHaveValue(
    'Browser policy investigation',
  )
  await expect(
    page.getByRole('link', {
      name: 'Browser policy investigation',
      exact: true,
    }),
  ).toBeVisible()
  await expect(page.getByRole('row')).toHaveCount(3)
  await screenshot(page, '03-postings-1440')
  await capturePhase6(page, 'job-postings')
  await page
    .getByRole('link', { name: 'Browser policy investigation', exact: true })
    .click()
  await expect(
    page.getByText('<script>original source text</script>', { exact: false }),
  ).toBeVisible()
  await expect(page.locator('.source-pane script')).toHaveCount(0)
  await page.getByRole('button', { name: 'Classify posting' }).click()
  await expect(
    page.getByRole('button', { name: 'Cancel', exact: true }),
  ).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByRole('button', { name: 'Classify posting' }).click()
  await expect(page.getByRole('dialog')).toContainText('Mock inference')
  await page.getByRole('button', { name: 'Submit classification' }).click()
  await expect(
    page.getByRole('heading', { name: 'Submission progress' }),
  ).toBeVisible()
  await expect(page.getByRole('progressbar')).toHaveAttribute('value', '1', {
    timeout: 12_000,
  })
  await expect(
    page.getByRole('heading', { name: /Single classification/ }),
  ).toBeVisible()

  await page.goto(
    `/workspace/postings?${new URLSearchParams({ q: 'Browser policy investigation', policyVersionId: v1.id })}`,
  )
  await expect(page.getByRole('row')).toHaveCount(3)
  await page
    .getByRole('checkbox', { name: 'Select all postings on this page' })
    .check()
  await page.getByRole('button', { name: 'Classify selected (2)' }).click()
  await expect(page.getByRole('dialog')).toContainText('2 postings')
  await page.getByRole('button', { name: 'Submit classification' }).click()
  await expect(page.getByRole('heading', { name: /Batch/ })).toBeVisible()
  await expect(page.getByRole('progressbar')).toHaveAttribute('value', '2', {
    timeout: 12_000,
  })
  expect(
    (await direct(request, `processing-jobs?postingId=${second.id}`)).items,
  ).toHaveLength(1)

  await nav.getByRole('link', { name: 'Policies' }).click()
  await page
    .getByRole('link', { name: 'Recruitment Fraud', exact: true })
    .click()
  await expect(
    page.getByRole('heading', { name: 'Policy versions' }),
  ).toBeVisible()
  await expect(page.getByText('Active', { exact: true })).toBeVisible()
  await screenshot(page, '06-policy-versions-1440')
  await capturePhase6(page, 'policies')
  await page.getByRole('link', { name: 'Create draft' }).click()
  const version = 'browser-v2'
  await page.getByLabel('Version name').fill(version)
  await page.getByLabel('Policy title').fill('Browser verification policy')
  const existingDemoSection = page.getByRole('group', {
    name: 'Section 6',
    exact: true,
  })
  if (await existingDemoSection.count())
    await existingDemoSection
      .getByRole('button', { name: 'Remove section 6' })
      .click()
  await page.getByRole('button', { name: 'Add section' }).click()
  await page.getByLabel('Section ID').last().fill('§6')
  await page.getByLabel('Section title').last().fill('Paid subscription')
  await page
    .getByLabel('Rule', { exact: true })
    .last()
    .fill(`Mandatory after probation. ${quote}`)
  await screenshot(page, '07-policy-editor-1440')
  await page.getByRole('button', { name: 'Save draft' }).click()
  await expect(
    page.getByRole('heading', { name: 'Browser verification policy' }),
  ).toBeVisible()
  await page.getByRole('link', { name: 'Edit draft' }).click()
  await page.getByLabel('Policy description').fill('Browser test revision.')
  await page.getByRole('button', { name: 'Save draft' }).click()
  await page.goto(
    `/workspace/policies/recruitment-fraud/compare?from=v1&to=${version}`,
  )
  await expect(page.getByText('Added', { exact: true })).toBeVisible()
  await screenshot(page, '08-policy-comparison-1440')
  await capturePhase6(page, 'policy-comparison')
  await page.goto(`/workspace/policies/recruitment-fraud/${version}`)
  await page.getByRole('button', { name: 'Publish version' }).click()
  await expect(page.getByRole('dialog')).toContainText(
    'Existing jobs and decisions keep their original policy snapshots.',
  )
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Publish version' })
    .click()
  await expect(page.getByRole('link', { name: 'Start backfill' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Edit draft' })).toHaveCount(0)
  await page.getByRole('link', { name: 'Start backfill' }).click()
  await page.getByLabel('Posting IDs').fill(source.id)
  await page
    .getByLabel('Reason')
    .fill('Verify policy changes through the browser.')
  await page.getByRole('button', { name: 'Review backfill' }).click()
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Start backfill' })
    .click()
  await expect(page.getByRole('progressbar')).toHaveAttribute('value', '1', {
    timeout: 12_000,
  })
  await expect(
    page.getByRole('heading', { name: `Backfill · ${version}` }),
  ).toBeVisible()
  await screenshot(page, '11-backfill-1440')
  await page.locator('.progress-jobs a').first().click()
  await expect(
    page.getByRole('heading', { name: 'Execution attempts' }),
  ).toBeVisible()
  await page.getByRole('link', { name: 'View posting' }).click()
  await expect(
    page.getByRole('heading', { name: 'Verified evidence' }),
  ).toBeVisible()
  await expect(page.locator('.source-pane mark')).toHaveText(quote)
  await page.getByRole('button', { name: /Description · 3/u }).click()
  await expect(page.locator('#quote-0-0')).toBeFocused()
  await expect(page.locator('.selected-mark')).toHaveText(quote)
  await expect(page.locator('.selected-mark')).toBeInViewport()
  await expect(page.getByRole('link', { name: /v1.*Allowed/u })).toBeVisible()
  await screenshot(page, '04-evidence-1440')
  await capturePhase6(page, 'evidence')
  for (const width of [1280, 768, 375]) {
    await page.setViewportSize({ width, height: 960 })
    await noOverflow(page)
    await screenshot(page, `04-evidence-${width}`)
  }
  await page.setViewportSize({ width: 1440, height: 960 })
  await page.getByRole('link', { name: /v1.*Allowed/u }).click()
  await expect(
    page.getByRole('heading', { name: 'Verified evidence' }),
  ).toBeVisible()
  await expect(page.locator('.source-pane mark')).toHaveCount(0)
  await expect(page.getByText('No evidence quotes supplied.')).toBeVisible()

  await nav.getByRole('link', { name: 'Evaluation' }).click()
  await page
    .getByRole('link', { name: 'Supporting reports', exact: true })
    .click()
  await page
    .getByRole('link', { name: /Live application verification/u })
    .click()
  await expect(page.getByText(/paid jobs directory/u)).toBeVisible()
  await page.getByRole('link', { name: /Frozen OpenAI validation/u }).click()
  await expect(
    page.getByText('Undefined', { exact: true }).first(),
  ).toBeVisible()
  await screenshot(page, '09-evaluation-1440')

  await nav.getByRole('link', { name: 'Processing Jobs' }).click()
  await expect(
    page.getByRole('columnheader', { name: 'Attempts' }),
  ).toBeVisible()
  await expect(
    page.getByRole('cell', { name: 'Backfill', exact: true }).first(),
  ).toBeVisible()
  await screenshot(page, '10-processing-1440')
  await capturePhase6(page, 'processing-jobs')
  await page.setViewportSize({ width: 375, height: 820 })
  await page.getByRole('button', { name: 'Toggle navigation' }).click()
  await nav.getByRole('link', { name: 'Job Postings' }).click()
  await expect(
    page.getByRole('heading', { name: 'Job Postings' }),
  ).toBeVisible()
  await noOverflow(page)
  await screenshot(page, '03-postings-375')
})

test('renders the official aggregate score on desktop and mobile', async ({
  page,
  request,
}) => {
  test.setTimeout(90000)
  await page.setViewportSize({ width: 1440, height: 960 })
  await signIn(page, 'publisher', publisher!)
  await page.getByRole('link', { name: 'Evaluation' }).click()
  const { reports } = workspaceEvaluationReportsSchema.parse(
    await direct(request, 'evaluation-reports'),
  )
  const official = reports.find(({ kind }) => kind === 'official')
  expect(official?.sampleSize).toBe(400)
  expect(official?.matrix).toBeDefined()
  await expect(
    page.getByRole('heading', { name: 'Official 400-posting benchmark' }),
  ).toBeVisible()
  for (const [label, value] of [
    ['Precision', official?.precision],
    ['Recall', official?.recall],
    ['F1', official?.f1],
    ['Fraud triage recall', official?.triageRecall],
  ] as const) {
    await expect(
      page.getByText(label, { exact: true }).locator('..').locator('dd'),
    ).toHaveText(value == null ? 'Undefined' : `${(100 * value).toFixed(1)}%`)
  }
  await expect(
    page
      .getByText('Total usage-derived cost', { exact: true })
      .locator('..')
      .locator('dd'),
  ).toHaveText(`$${official!.totalCostUsd!.toFixed(6)}`)
  const matrix = page.getByRole('table').filter({
    has: page.getByRole('columnheader', { name: 'Historical label' }),
  })
  const labels = ['ALLOWED', 'VIOLATING', 'NEEDS_REVIEW', 'FAILED'] as const
  for (const gold of ['fraud', 'legitimate'] as const) {
    const row = matrix.getByRole('row').filter({
      has: page.getByRole('rowheader', {
        name: gold === 'fraud' ? 'Fraud' : 'Legitimate',
        exact: true,
      }),
    })
    await expect(row.getByRole('cell')).toHaveText(
      labels.map((label) => String(official!.matrix![gold][label])),
    )
  }
  const aggregate = await page.request.get('/api/workspace/evaluation-reports')
  expect(aggregate.ok()).toBe(true)
  expect(await aggregate.json()).toEqual(
    await direct(request, 'evaluation-reports'),
  )
  expect(await aggregate.text()).not.toMatch(
    /"(jobId|job_id|gold|fraudulent|evidenceQuotes|apiKey|OPENAI_API_KEY|GROQ_API_KEY)"\s*:/u,
  )
  const execution = await page.request.get('/api/workspace/execution')
  expect(execution.ok()).toBe(true)
  expect(await execution.text()).not.toMatch(
    /"(apiKey|OPENAI_API_KEY|GROQ_API_KEY)"\s*:/u,
  )
  await expect(page.getByText('397/397', { exact: true })).toHaveCount(2)
  await capturePhase6(page, 'official-evaluation')
  const workspace = page.locator('.analyst-workspace')
  const rail = page.getByRole('navigation', { name: 'Primary navigation' })
  const railTop = await rail.evaluate(
    (element) => element.getBoundingClientRect().top,
  )
  await page.mouse.move(900, 750)
  await page.mouse.wheel(0, 1000)
  await expect
    .poll(() => workspace.evaluate((element) => element.scrollTop))
    .toBeGreaterThan(0)
  expect(await page.evaluate(() => window.scrollY)).toBe(0)
  expect(
    await rail.evaluate((element) => element.getBoundingClientRect().top),
  ).toBe(railTop)
  await expect(rail.getByRole('link', { name: 'Evaluation' })).toBeInViewport()
  await page.screenshot({
    path: 'test-results/phase6-screenshots/official-evaluation-scrolled-1440.png',
    animations: 'disabled',
  })
  await workspace.evaluate((element) => element.scrollTo(0, 0))
  const sections = page.getByRole('navigation', { name: 'Evaluation sections' })
  const comparison = sections.getByRole('link', { name: 'Model comparison' })
  await comparison.focus()
  await page.keyboard.press('Enter')
  await expect(
    page.getByRole('heading', { name: 'Paired development comparison' }),
  ).toBeVisible()
  await expect(page.getByRole('table').getByRole('row')).toHaveCount(6)
  await expect(page.getByText('Unmeasured', { exact: true })).toHaveCount(3)
  await capturePhase6(page, 'model-comparison')
  await sections.getByRole('link', { name: 'Error analysis' }).click()
  await expect(page.getByText('Masked contact information')).toBeVisible()
  await capturePhase6(page, 'error-analysis')
  await sections.getByRole('link', { name: 'Methodology' }).click()
  await expect(page.getByText('Freeze SHA-256')).toBeVisible()
  await capturePhase6(page, 'methodology')
  await page.getByRole('link', { name: 'Documentation' }).click()
  await expect(
    page.getByRole('link', { name: 'Policy adaptation demo' }),
  ).toBeVisible()
  await capturePhase6(page, 'documentation')
})

test('shows a retryable API error and recovers from an unavailable read', async ({
  page,
}) => {
  await signIn(page, 'publisher', publisher!)
  const unavailable = '**/api/workspace/postings?*'
  await page.route(unavailable, (route) =>
    route.fulfill({
      status: 503,
      json: { message: 'The Gatekeeper API is temporarily unavailable' },
    }),
  )
  await page.getByRole('link', { name: 'Job Postings', exact: true }).click()
  await expect(page.locator('.notice[role=alert]')).toContainText(
    'temporarily unavailable',
  )
  await page.unroute(unavailable)
  await page.getByRole('button', { name: 'Retry', exact: true }).click()
  await expect(page.locator('.notice[role=alert]')).toHaveCount(0)
  await expect(
    page
      .getByRole('table')
      .or(page.getByRole('heading', { name: 'No postings match' })),
  ).toBeVisible()
})
