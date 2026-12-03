// @covers client/components/board/
// @covers replay-viewer/src/
import { expect, test, type FrameLocator, type Page } from '@playwright/test'
import { createWorkSession } from '../server/__tests__/_helpers/session-fixtures'
import { serializeState } from '../shared/session/serialization'
import { BACKEND_URL, browserRequestHeaders } from './fixtures'
import { joinRoomClients, roomDriver, roomSnapshot } from './room-command-driver'

const seats = [
  { name: 'Willow', color: 'yellow', action: 'Forest' },
  { name: 'Willow Creek', color: 'blue', action: 'Fishing' },
] as const

async function expectPlacements(view: Page | FrameLocator) {
  const colors = []
  for (const { name, color, action } of seats) {
    const row = view.locator('.action-log__text').filter({ hasText: `places a farmer: ${action}` })
    await expect(row).toHaveText(`${name} places a farmer: ${action}`)
    const player = row.locator(`[data-player-color="${color}"]`)
    await expect(player).toHaveText(name)
    const ink = await player.evaluate(el => getComputedStyle(el).color)
    expect(ink).not.toBe(await row.evaluate(el => getComputedStyle(el).color))
    colors.push(ink)
  }
  expect(new Set(colors).size).toBe(2)
  const log = view.locator('.action-log__body')
  expect(await log.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
}

test('two seats keep their colors in live action logs and the completed Replay', async ({ browser, page, request }, testInfo) => {
  const other = await browser.newPage({ viewport: { width: 390, height: 844 } })
  try {
    await joinRoomClients([page, other], request)
    const driver = roomDriver([page, other])
    const fixture = createWorkSession({ seed: 2138, configure(state) {
      state.players.forEach((player, index) => {
        player.name = seats[index]!.name
        player.nameIsDefault = false
        player.color = seats[index]!.color
      })
    } })
    try {
      await driver.command(0, { type: 'loadGame', state: fixture.withCtx(() => serializeState(fixture.state, {})) })
    } finally { fixture.dispose() }
    await driver.ui(0, () => page.locator('[data-action-id="forest"] button').first().click())
    await driver.ui(0, () => page.getByRole('button', { name: 'Confirm switch', exact: true }).click())
    await driver.ui(1, () => other.locator('[data-action-id="fishing"] button').first().click())
    for (const [label, view] of [['desktop', page], ['mobile', other]] as const) {
      await expectPlacements(view)
      await testInfo.attach(label, { body: await view.locator('.action-log').screenshot(), contentType: 'image/png' })
    }

    const { state } = await roomSnapshot(page)
    const completed = await request.post(`${BACKEND_URL}/api/test/replays/completed`, { headers: browserRequestHeaders(), data: { state } })
    expect(completed.status(), await completed.text()).toBe(201)
    const { roomId } = await completed.json()
    await page.goto(`/?context=${roomId}`)
    await page.getByRole('button', { name: /Willow Creek/ }).click()
    const replay = page.frameLocator('iframe')
    await expectPlacements(replay)
    await testInfo.attach('replay', { body: await replay.locator('.action-log').screenshot(), contentType: 'image/png' })
  } finally { await other.close() }
})
