// @covers client/components/common/PlayerCard.tsx
// @covers client/components/board/ScoringPad.tsx
// @covers client/app/farm-board-projection.ts
import { expect, test, type Page } from '@playwright/test'
import { createWorkSession } from '../server/__tests__/_helpers/session-fixtures'
import { takeMajorImprovementFromSupply } from '../shared/cards/major/supply'
import { serializeState } from '../shared/session/serialization'
import { joinRoomClients, roomDriver, roomSnapshot } from './room-command-driver'

const PAWNBROKER = 'CWM039_Pawnbroker'
const WELL = 'Major_Well'

for (const width of [1440, 390]) test(`a pledged improvement shows 0 points and a pledge badge to both seats at ${width}px`, async ({ browser, request }, testInfo) => {
  const mobile = width === 390
  const pages: [Page, Page] = [
    await browser.newPage({ viewport: { width, height: 900 }, hasTouch: mobile }),
    await browser.newPage({ viewport: { width, height: 900 }, hasTouch: mobile }),
  ]
  const driver = roomDriver(pages)
  let joined = false
  try {
    await joinRoomClients(pages, request)
    joined = true
    const fixture = createWorkSession({ seed: 3901, configure(state) {
      state.round = 5
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.cardStates = {}
      }
      const owner = state.players[0]!
      owner.occupationPlayed = [PAWNBROKER]
      takeMajorImprovementFromSupply(state, 'Major_Fireplace1')
      takeMajorImprovementFromSupply(state, WELL)
      owner.improvements = ['Major_Fireplace1', WELL]
      owner.resources.food = 0
    } })
    try {
      await driver.command(0, { type: 'loadGame', state: fixture.withCtx(() => serializeState(fixture.state, { actionHooks: fixture.actionHooks })) })
    } finally { fixture.dispose() }

    await driver.command(0, { type: 'anytime', actionId: `${PAWNBROKER}-pledge` })
    const menu = await roomSnapshot(pages[0])
    if (menu.interaction.stateId !== 'wait' || menu.interaction.request.kind !== 'choice') throw new Error(JSON.stringify(menu.interaction))
    const wellOption = menu.interaction.request.options.find(option => option.labelParams?.card === `{card:${WELL}}`)!
    const optionButton = pages[0].locator('.interaction-option-main', { hasText: 'Pledge Well' })
    await expect(optionButton).toHaveCount(1)
    await expect(optionButton).toContainText('4')
    await expect(optionButton).toContainText('12')
    await driver.command(0, { type: 'choice', value: wellOption.value })

    for (const [index, page] of pages.entries()) {
      const card = page.locator(`.played-cards [data-card-anchor="${WELL}"]`).first()
      await card.scrollIntoViewIfNeeded()
      await expect(card.locator('.card-score')).toHaveText('0')
      const badge = card.getByTestId('card-pledge-badge')
      await expect(badge).toHaveText('Pledged')
      await expect(badge).toHaveAttribute('title', /Pledged by Pawnbroker/)
      await expect(page.locator(`.played-cards [data-card-anchor="Major_Fireplace1"]`).first().getByTestId('card-pledge-badge')).toHaveCount(0)
      await card.screenshot({ path: testInfo.outputPath(`card-${index}.png`) })

      // A played card opens its preview on hover, or on a long press with touch.
      if (mobile) {
        const box = (await card.boundingBox())!
        const point = { pointerType: 'touch', isPrimary: true, clientX: box.x + box.width / 2, clientY: box.y + box.height / 2 }
        await card.dispatchEvent('pointerdown', point)
        await page.waitForTimeout(600)
        await card.dispatchEvent('pointerup', point)
      } else await card.hover()
      const details = page.locator('.card-hover-preview')
      await expect(details).toBeVisible()
      await expect(details.locator('.card-score')).toHaveText('0')
      await expect(details.getByTestId('card-pledge-badge')).toHaveText('Pledged')
      if (mobile) await page.locator('.game-layout').dispatchEvent('pointerdown', { pointerType: 'touch', isPrimary: true })
      else await page.mouse.move(0, 0)
      await expect(details).toBeHidden()

      await page.locator('.game-layout__right').getByRole('button', { name: 'Scoring Pad', exact: true }).click()
      const pad = page.locator('.scoring-pad')
      await expect(page.locator('.scoring-overlay')).toHaveCSS('opacity', '1')
      const row = pad.locator(`[data-score-row="card-${WELL}"]`)
      await expect(row).toHaveCount(1)
      await expect(row.getByTestId('scoring-pledge-badge')).toHaveAttribute('title', /Pledged by Pawnbroker/)
      await expect(row.locator('.scoring-cell-value').first()).toContainText('0')
      await pad.screenshot({ path: testInfo.outputPath(`pad-${index}.png`) })
      await pad.getByRole('button', { name: 'Close', exact: true }).click()
    }
  } finally {
    try { if (joined) await driver.newGame() }
    finally { await Promise.all(pages.map(page => page.close())) }
  }
})
