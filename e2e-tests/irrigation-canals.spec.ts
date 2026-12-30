// @covers client/components/board/
// @covers shared/irrigation/
import { devices, expect, test, type APIRequestContext, type Page, type TestInfo } from '@playwright/test'
import { createWorkSession } from '../server/__tests__/_helpers/session-fixtures'
import { serializeState } from '../shared/session/serialization'
import type { SessionResponse } from '../shared/contract/types'
import { browserRequestHeaders, BACKEND_URL } from './fixtures'

async function prepare(page: Page, request: APIRequestContext, options: { playerCount: number; moor?: boolean }, locale = 'en') {
  const setup = {
    playerCount: options.playerCount,
    enableFarmersOfTheMoor: options.moor === true,
    allowIncompleteFarmersOfTheMoorMinorDeal: options.moor === true,
  }
  expect((await request.post(`${BACKEND_URL}/api/game/new-sandbox`, {
    headers: browserRequestHeaders(), data: { ...setup, seed: 73, customCardIds: [] },
  })).ok()).toBe(true)
  const fixture = createWorkSession({ seed: 73, options: { ...setup, enableIrrigation: true }, configure: state => {
    state.players[0]!.resources.wood = 5
    state.players[0]!.canals = ['H-2-4']
    state.players[0]!.fenceSegments = [{ edge: 'H-2-4', type: 'fence', source: { kind: 'own', ownerPlayerId: 'p1' } }]
  } })
  try {
    expect((await request.post(`${BACKEND_URL}/api/game/load`, { headers: browserRequestHeaders(),
      data: { state: fixture.withCtx(() => serializeState(fixture.state, { actionHooks: fixture.actionHooks })) },
    })).ok()).toBe(true)
  } finally { fixture.dispose() }
  await page.addInitScript(value => localStorage.setItem('open-agricola-locale-v2', value), locale)
  await page.goto('/?page=game&player=p1&embedded=1&devMode=1')
  await expect(page.locator('.game-layout')).toBeVisible()
}

const farm = (page: Page) => page.locator('[data-interaction-focus="farm"][data-focus-player="p1"]')
const edge = (page: Page, id: string) => farm(page).locator(`[data-fence-edge="${id}"]`)
const water = (page: Page, id: string) => edge(page, id).locator('.farm-water')

async function sendAndRead(page: Page, path: string, act: () => Promise<void>): Promise<SessionResponse> {
  const reply = page.waitForResponse(response => response.url().endsWith(path))
  await act()
  return (await reply).json()
}

async function buildTwoCanals(page: Page, testInfo: TestInfo) {
  const board = page.locator('.action-board')
  await expect(water(page, 'V-0-5')).toHaveAttribute('data-water', 'river')
  await expect(water(page, 'H-2-4')).toHaveAttribute('data-water', 'canal')
  await expect(edge(page, 'H-2-4')).toHaveClass(/\bactive\b/)
  await board.screenshot({ path: testInfo.outputPath('irrigation-board.png') })

  const opened = await sendAndRead(page, '/api/game/action', () => board.locator('[data-action-id="irrigation"] button').first().click())
  expect(opened.ok, opened.error).toBe(true)
  const confirm = page.locator('.interaction-bar [data-choice-value="confirm"]')
  await expect(confirm).toBeDisabled()
  await expect(edge(page, 'H-1-3').locator('button')).toHaveCount(0)

  await edge(page, 'H-1-4').locator('button').click()
  await edge(page, 'H-1-3').locator('button').click()
  await expect(page.locator('.interaction-bar')).toContainText('Selected 2 / Max 3')
  await edge(page, 'H-1-4').locator('button').click()
  await expect(water(page, 'H-1-3')).toHaveCount(0)
  await expect(page.locator('.interaction-bar')).toContainText('Selected 0 / Max 3')

  await edge(page, 'H-1-4').locator('button').click()
  await edge(page, 'V-0-4').locator('button').click()
  await expect(water(page, 'V-0-4')).toHaveAttribute('data-water', 'pending')
  await farm(page).screenshot({ path: testInfo.outputPath('irrigation-selection.png') })
  const built = await sendAndRead(page, '/api/game/commit-selection', () => confirm.click())
  expect(built.ok, built.error).toBe(true)
  expect(built.state.players[0]).toMatchObject({ canals: ['H-2-4', 'H-1-4', 'V-0-4'], resources: { wood: 3, clay: 1 } })
  await expect(water(page, 'V-0-4')).toHaveAttribute('data-water', 'canal')
  await expect(page.locator('body')).toContainText('Build 2 canal(s)')
  await farm(page).screenshot({ path: testInfo.outputPath('irrigation-built.png') })
}

for (const moor of [false, true]) {
  test(`chooses, cancels and builds canals on a desktop ${moor ? 'with Farmers of the Moor' : 'with Irrigation alone'}`, async ({ page, request }, testInfo) => {
    await page.setViewportSize({ width: 1440, height: 1000 })
    await prepare(page, request, { playerCount: 2, moor })
    const rail = ['irrigation', ...moor ? ['moor-infirmary', 'moor-resource-market-12'] : []]
    for (const id of rail) await expect(page.locator(`.action-board [data-action-id="${id}"]`)).toBeVisible()
    await buildTwoCanals(page, testInfo)
  })
}

test('shows both Irrigation spaces in a five-player game with Farmers of the Moor', async ({ page, request }, testInfo) => {
  await page.setViewportSize({ width: 1920, height: 1100 })
  await prepare(page, request, { playerCount: 5, moor: true })
  const boxes = await Promise.all(['moor-infirmary', 'irrigation', 'trenching'].map(async id => {
    const box = await page.locator(`.action-board [data-action-id="${id}"]`).boundingBox()
    if (!box) throw new Error(`${id} is not on the board`)
    return box
  }))
  for (const [index, box] of boxes.slice(1).entries()) expect(box.y).toBeGreaterThan(boxes[index]!.y + boxes[index]!.height)
  await page.locator('.action-board').screenshot({ path: testInfo.outputPath('irrigation-five-players.png') })
})

test.describe('phone', () => {
  const { defaultBrowserType: _browser, ...phone } = devices['iPhone 13']
  test.use(phone)

  test('builds canals by touch', async ({ page, request }, testInfo) => {
    await prepare(page, request, { playerCount: 2 })
    await buildTwoCanals(page, testInfo)
  })
})
