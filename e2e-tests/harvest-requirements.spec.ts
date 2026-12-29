// @covers client/components/board/
// @covers shared/session/harvest-requirements.ts
import { expect, test } from '@playwright/test'
import { createWorkSession } from '../server/__tests__/_helpers/session-fixtures'
import { setActiveWorkerCount, setNewbornCount } from '../shared/domain/player'
import { writeCardExtraData } from '../shared/cards/helpers/card-state'
import { serializeState } from '../shared/session/serialization'
import { joinRoomClients, roomDriver } from './room-command-driver'
import { matrixVariant } from './helpers/extended'

test.describe.configure({ mode: 'serial' })

for (const locale of ['en', 'zh'] as const) {
  test(`resource panels show synchronized harvest needs on desktop and mobile in ${locale}`, matrixVariant(locale === 'en'), async ({ browser, request }, testInfo) => {
    const pages = [await browser.newPage(), await browser.newPage()]
    try {
      await joinRoomClients(pages, request, locale)
      const driver = roomDriver(pages)
      const fixture = createWorkSession({ seed: 5421, options: {
        enableFarmersOfTheMoor: true, allowIncompleteFarmersOfTheMoorMinorDeal: true,
      }, configure(state) {
        state.round = 3
        setActiveWorkerCount(state.players[0]!, 3)
        setNewbornCount(state.players[0]!, 1)
        state.players[0]!.minorPlayed = ['M086_SpinningMill']
        writeCardExtraData(state.players[0]!, 'M086_SpinningMill', 'heatingRoomDiscount', 2)
        state.players[1]!.houseType = 'clay'
        for (const player of state.players) Object.assign(player.resources, { food: 3, fuel: 0 })
      } })
      const initial = fixture.withCtx(() => serializeState(fixture.state, {}))
      fixture.dispose()
      await driver.command(0, { type: 'loadGame', state: initial })
      const label = (resource: 'food' | 'fuel', held: number, count: number, countdown: string) => locale === 'en'
        ? `${resource === 'food' ? 'Food' : 'Fuel'}: ${held} · ${resource === 'food' ? 'Feeding' : 'Heating'} requires ${count} ${resource} · ${countdown}`
        : `${resource === 'food' ? '食物' : '燃料'}: ${held} · ${resource === 'food' ? '喂养' : '供暖'}需要${count}${resource === 'food' ? '食物' : '燃料'} · ${countdown}`
      const countdown = locale === 'en' ? 'Harvest in 1 round' : '还有 1 回合收获'
      for (const page of pages) {
        await page.setViewportSize({ width: 1920, height: 1080 })
        const overview = page.locator('.desktop-player-overview__player')
        await expect(overview.nth(0).getByTitle(label('food', 3, 6, countdown))).toHaveText('3/6')
        await expect(overview.nth(0).getByTitle(label('fuel', 0, 2, countdown))).toHaveText('0/2')
        await expect(overview.nth(1).getByTitle(label('food', 3, 4, countdown))).toHaveText('3/4')
        await expect(overview.nth(1).getByTitle(label('fuel', 0, 1, countdown))).toHaveText('0/1')
        await expect(page.locator('.harvest-need--short')).toHaveCount(0)
      }
      const page = pages[0]!
      const farm = page.locator('.game-layout__center .farm-header .player-resources-compact').first()
      await expect(farm.getByLabel(label('food', 3, 6, countdown))).toHaveText('3/6')
      await page.screenshot({ path: testInfo.outputPath('harvest-needs-desktop.png') })
      await page.locator('.desktop-player-overview__name').nth(1).click()
      await expect(farm.getByLabel(label('food', 3, 4, countdown))).toHaveText('3/4')
      await expect(farm.getByLabel(label('fuel', 0, 1, countdown))).toHaveText('0/1')
      await page.setViewportSize({ width: 390, height: 844 })
      await farm.scrollIntoViewIfNeeded()
      await expect(farm).toBeInViewport()
      await expect(farm.getByLabel(label('fuel', 0, 1, countdown))).toBeVisible()
      const bounds = await farm.boundingBox()
      expect(bounds).not.toBeNull()
      expect(bounds!.x).toBeGreaterThanOrEqual(0)
      expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(390)
      await page.screenshot({ path: testInfo.outputPath('harvest-needs-mobile.png') })
      await driver.reload()
      await expect(farm.getByLabel(label('food', 3, 6, countdown))).toHaveText('3/6')

      const base = createWorkSession({ seed: 5422, configure(state) {
        state.round = 4
        state.players[0]!.resources.food = 1
        state.players[1]!.resources.food = 4
      } })
      const baseState = base.withCtx(() => serializeState(base.state, {}))
      base.dispose()
      await driver.command(0, { type: 'loadGame', state: baseState })
      const harvest = locale === 'en' ? 'Harvest this round' : '本回合收获'
      const short = farm.getByLabel(label('food', 1, 4, harvest)).locator('.harvest-need--short')
      await expect(short).toHaveText('1/4')
      await expect(short).toHaveCSS('background-color', 'rgb(179, 38, 30)')
      const overview = pages[1]!.locator('.desktop-player-overview__player')
      await expect(overview.nth(0).locator('.harvest-need--short')).toHaveText('1/4')
      await expect(overview.nth(1).getByTitle(label('food', 4, 4, harvest))).toHaveText('4/4')
      await expect(overview.nth(1).locator('.harvest-need--short')).toHaveCount(0)
      await pages[1]!.locator('.desktop-player-overview').screenshot({ path: testInfo.outputPath('harvest-short-desktop.png') })
      await expect(farm.locator('.res-icon-fuel')).toHaveCount(0)
      await farm.scrollIntoViewIfNeeded()
      await page.screenshot({ path: testInfo.outputPath('harvest-this-round-mobile.png') })
    } finally {
      await Promise.all(pages.map(page => page.close()))
    }
  })
}
