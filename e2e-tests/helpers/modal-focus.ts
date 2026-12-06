import type { Page } from '@playwright/test'

export async function keepStylesheetLoading(page: Page) {
  await page.route('**/never-loads.css', () => {})
  await page.addInitScript(() => addEventListener('load', () => {
    const link = document.createElement('link')
    link.rel = 'stylesheet'
    link.href = '/never-loads.css'
    document.head.append(link)
  }))
}
