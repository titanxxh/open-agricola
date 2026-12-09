// @covers client/components/board/
// @covers replay-viewer/src/
import { expect, test, type FrameLocator, type Page } from '@playwright/test'
import { BACKEND_URL, FRONTEND_URL, browserRequestHeaders } from './fixtures'
import { authenticateRoomClient } from './room-command-driver'
import { finishWsOpening, observeWsOpening } from './helpers/ws-opening'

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
    const host = observeWsOpening(page)
    const guest = observeWsOpening(other)
    const suffix = crypto.randomUUID().slice(0, 8)
    for (const [index, client] of [page, other].entries()) {
      await authenticateRoomClient(client, request, `log_${suffix}_${index}`, seats[index]!.name)
      await client.addInitScript(() => localStorage.setItem('open-agricola-locale-v2', 'en'))
    }
    await page.goto(`${FRONTEND_URL}/?player=p1&transport=ws&maxPlayers=2`)
    const inviteId = await page.locator('.ws-invite-roomid strong').innerText()
    const hostColor = page.locator('.ws-color-option[data-player-color=yellow]')
    await hostColor.click()
    await expect(hostColor).toHaveAttribute('aria-pressed', 'true')
    await other.goto(`${FRONTEND_URL}/?player=p2&transport=ws&room=${inviteId}`)
    const guestColor = other.locator('.ws-color-option[data-player-color=blue]')
    await guestColor.click()
    await expect(guestColor).toHaveAttribute('aria-pressed', 'true')
    await other.getByRole('button', { name: 'Confirm color and start', exact: true }).click()
    await finishWsOpening([host, guest])

    const turns = [
      { seat: host, action: 'forest' },
      { seat: guest, action: 'fishing' },
    ]
    if (host.index !== host.latest!.payload.state.currentPlayerIndex) turns.reverse()
    const [first, second] = turns
    await first.seat.page.locator(`[data-action-id="${first.action}"] button`).first().click()
    await first.seat.page.getByRole('button', { name: 'Confirm switch', exact: true }).click()
    await second.seat.page.locator(`[data-action-id="${second.action}"] button`).first().click()
    for (const [label, view] of [['desktop', page], ['mobile', other]] as const) {
      await expectPlacements(view)
      await testInfo.attach(label, { body: await view.locator('.action-log').screenshot(), contentType: 'image/png' })
    }

    const { state } = host.latest!.payload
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
