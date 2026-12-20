import { expect, test } from '@playwright/test'

for (const width of [375, 768, 1440]) {
  test(`system status at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/')
    await page.keyboard.press('Tab')
    await expect(
      page.getByRole('link', { name: 'Skip to main content' }),
    ).toBeFocused()
    await expect(
      page.getByRole('heading', { name: 'System status' }),
    ).toBeVisible()
    await expect(page.getByText('Operational', { exact: true })).toHaveCount(3)
    await expect(page.getByText('v1', { exact: true })).toBeVisible()
    if (process.env.GATEKEEPER_TEST_EXPECT_DATASET === '1') {
      await expect(page.getByText('17,480', { exact: true })).toBeVisible()
    }
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(width)
    await page.getByRole('button', { name: 'Refresh status' }).click()
    await expect(
      page.getByRole('button', { name: 'Refresh status' }),
    ).toBeEnabled()
  })
}

test('publishes only the curated guides without a workspace session', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 375, height: 900 })
  await page.goto('/')
  await page.getByRole('link', { name: 'Documentation' }).click()
  await expect(page).toHaveURL(/\/docs$/u)
  await expect(
    page.getByRole('heading', { name: 'Gatekeeper documentation' }),
  ).toBeVisible()

  const topics = page.getByRole('navigation', { name: 'Documentation pages' })
  for (const title of [
    'Try the demo',
    'Architecture',
    'Evaluation results',
    'Run locally',
    'API reference',
  ]) {
    await topics.getByRole('link', { name: title, exact: true }).click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(title)
    await expect(topics.getByRole('link', { name: title })).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(375)
  }
  await expect(page.getByRole('table')).toHaveCount(3)
  await expect(
    page.getByText('GET /v1/openapi.json', { exact: true }),
  ).toBeVisible()
  expect((await request.get('/docs/deployment/coolify')).status()).toBe(404)
  expect((await request.get('/docs/results.md')).status()).toBe(404)
  expect((await request.get('/api/workspace/execution')).status()).toBe(401)
  await page.getByRole('link', { name: 'Analyst workspace' }).click()
  await expect(page).toHaveURL(/\/sign-in$/u)
})
