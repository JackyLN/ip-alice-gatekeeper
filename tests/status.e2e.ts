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
