// @covers client/app/workshop/
import { test, expect } from '@playwright/test'

test('workshop opens with lazy-loaded sandbox bundle', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (err) => errors.push(err.message))
  await page.route('**/client/app/WorkshopPage.tsx*', async route => {
    await new Promise(resolve => setTimeout(resolve, 800))
    await route.continue()
  })
  const workshopRequest = page.waitForRequest(request =>
    request.url().includes('/client/app/WorkshopPage.tsx')
  )

  await page.goto('/?page=workshop&player=p1&devMode=1')

  await workshopRequest
  await expect(page.getByRole('link', { name: '返回大厅' })).toBeVisible()
  await expect(page.getByTestId('workshop-root')).toBeVisible({ timeout: 30_000 })

  await expect(page.getByTestId('workshop-root').locator('.ws-loading')).toHaveCount(0)
  expect(errors).toEqual([])
})
