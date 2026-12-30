// @covers client/components/board/
// @covers shared/cards/H/
import { expect, test } from '@playwright/test'
import type { SerializedGameState } from '../shared/session/serialization'
import { browserRequestHeaders, BACKEND_URL, FRONTEND_URL, postJson } from './fixtures'
import { matrixVariant } from './helpers/extended'

const HUTS = 'H042_BeachHuts'
const DEMAND = 'H082_WorkOnDemand'
const BETWEEN = { kind: 'betweenSpaces', spaceIds: ['fishing', 'reed-bank'] }

for (const { playerCount, width } of [
  { playerCount: 2, width: 1440 },
  { playerCount: 2, width: 390 },
  { playerCount: 4, width: 1440 },
  { playerCount: 4, width: 390 },
]) {
  test(`card goods show between action spaces and on harvest symbols for ${playerCount} players at ${width}px`, matrixVariant(playerCount === 2), async ({ page, request }) => {
    await page.setViewportSize({ width, height: 1000 })
    await page.addInitScript(() => localStorage.setItem('open-agricola-locale-v2', 'en'))
    const fresh = await request.post(`${BACKEND_URL}/api/game/new-sandbox`, { headers: browserRequestHeaders(),
      data: { seed: 8142, playerCount, customCardIds: [] },
    })
    expect(fresh.ok(), await fresh.text()).toBe(true)
    const { state } = await fresh.json() as { state: SerializedGameState }
    for (const player of state.players) {
      player.minorHand = ['__test_placeholder__']
      player.occupationHand = ['__test_placeholder__']
    }
    const owner = state.players[0]!
    owner.minorPlayed = [HUTS, DEMAND]
    owner.cardStates = {
      [HUTS]: { extraData: { boardMarkers: [{ anchor: BETWEEN, resources: { stable: 1 } }] } },
      [DEMAND]: { extraData: { boardMarkers: [[4, 'wood'], [7, 'clay'], [9, 'reed'], [11, 'stone'], [14, 'wood']]
        .map(([round, resource]) => ({ anchor: { kind: 'harvest', round }, resources: { [resource!]: 1 } })) } },
    }
    state.futureMeeples = [{ id: 'plans', cardId: 'G014_ExpansionPlans', playerId: owner.id, round: 5, actionId: null, resources: {}, roomType: 'stone' }]
    expect((await postJson(request, `${BACKEND_URL}/api/game/load`, { state })).ok).toBe(true)
    await page.goto(`${FRONTEND_URL}/?page=game&player=p1&embedded=1&devMode=1`)
    const board = page.locator('.action-board')
    await expect(board).toBeVisible()

    const huts = page.locator('[data-board-marker="between-fishing-reed-bank"] .board-marker')
    await expect(huts).toHaveAttribute('aria-label', /Beach Huts \(1 Stable\)/)
    await expect(huts.locator('.res-icon-barn')).toBeVisible()
    await expect(page.locator('[data-board-marker^="harvest-"]')).toHaveCount(5)
    await expect(page.locator('[data-source-card="G014_ExpansionPlans"] .res-icon-room-stone')).toBeVisible()

    const { marker, fishing, reedBank, harvests } = await board.evaluate(element => {
      const centerOf = (selector: string, index = 0) => {
        const target = element.querySelectorAll(selector)[index]
        if (!target?.getClientRects().length) throw new Error(`Missing box for ${selector} at index ${index}`)
        const { x, y, width, height } = target.getBoundingClientRect()
        return { x: x + width / 2, y: y + height / 2 }
      }
      const rounds = [[0, 4], [1, 7], [2, 9], [3, 11], [5, 14]] as const
      return {
        marker: centerOf('[data-board-marker="between-fishing-reed-bank"]'),
        fishing: centerOf('[data-action-id="fishing"]'),
        reedBank: centerOf('[data-action-id="reed-bank"]'),
        harvests: rounds.map(([index, round]) => ({
          round,
          symbol: centerOf('.harvest-marker', index),
          goods: centerOf(`[data-board-marker="harvest-${round}"]`),
        })),
      }
    })
    expect(marker.y).toBeGreaterThan(reedBank.y)
    expect(marker.y).toBeLessThan(fishing.y)
    expect(marker.x).toBeGreaterThan(fishing.x)
    expect(marker.x).toBeLessThan(reedBank.x)
    for (const { round, symbol, goods } of harvests) {
      expect(Math.abs(goods.x - symbol.x), `Harvest ${round} horizontal offset`).toBeLessThan(2)
      expect(Math.abs(goods.y - symbol.y), `Harvest ${round} vertical offset`).toBeLessThan(2)
    }
    await board.screenshot({ path: `output/playwright/board-markers-${playerCount}p-${width}.png` })

    await page.locator('[data-action-id="fishing"] button').first().click()
    await page.getByRole('button', { name: 'Place 1 stable between Fishing and Reed Bank', exact: true }).first().click()
    await expect(huts).toHaveAttribute('aria-label', /Beach Huts \(2 Stable\)/)
    await expect(huts).toContainText('2')
  })
}
