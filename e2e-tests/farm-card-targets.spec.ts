// @covers client/components/board/
import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { createWorkSession } from '../server/__tests__/_helpers/session-fixtures'
import { serializeState } from '../shared/session/serialization'
import type { SessionResponse } from '../server/game/authoritative-session'
import { browserRequestHeaders, BACKEND_URL } from './fixtures'
import { matrixVariant } from './helpers/extended'

async function prepare(page: Page, request: APIRequestContext, kind: 'sow' | 'occupied-fields' | 'animals') {
  expect((await request.post(`${BACKEND_URL}/api/game/new-sandbox`, { headers: browserRequestHeaders(),
    data: { seed: 1372, playerCount: 2, customCardIds: [] },
  })).ok()).toBe(true)
  const fixture = createWorkSession({ seed: 1372, configure: state => {
    state.round = 5
    for (const player of state.players) player.resources.food = 20
    const player = state.players[0]!
    if (kind !== 'animals') {
      state.roundActionOrder = state.roundActionOrder.map(() => null)
      state.roundActionOrder[0] = 'grain-utilization'
      player.occupationPlayed = ['B113_PatchCaregiver', 'B115_TinsmithMaster']
      player.fields = [{ row: 0, col: 2, stacks: [] }]
      player.resources.grain = 2
      if (kind === 'occupied-fields') {
        player.minorPlayed = ['CFL001_FarmCart']
        player.fields[0]!.stacks = [{ kind: 'vegetable', remaining: 2 }]
        player.cardStates.B113_PatchCaregiver = { extraData: { cardFieldStacks: [{ crop: 'vegetable', remaining: 2 }] } }
      } else {
        player.cardStates.B113_PatchCaregiver = { extraData: { cardFieldStacks: [null] } }
      }
    } else {
      player.minorPlayed = ['C011_WildlifeReserve']
      player.farmyardSpaceStates = [0, 1, 2].flatMap(row => [0, 1, 2, 3, 4].map(col => (
        { spaceKey: `${row}-${col}`, sourceCardId: 'CWM103_Raspberries', kind: 'farmyard-goods-token', resources: { food: 1 } })))
      Object.assign(player.resources, { sheep: 1, boar: 1, cattle: 1 })
      player.houseAnimals = { '2-0': 'cattle' }
      player.pastures = [{ id: 'nearby-pasture', tiles: [{ row: 0, col: 2 }], animalType: 'sheep', animalCount: 1 }]
      player.cardStates.C011_WildlifeReserve = { extraData: { animalCounts: { boar: 1 } } }
      state.actionSpaces.find(space => space.id === 'sheep-market')!.resources.sheep = 2
    }
  } })
  try {
    expect((await request.post(`${BACKEND_URL}/api/game/load`, { headers: browserRequestHeaders(),
      data: { state: fixture.withCtx(() => serializeState(fixture.state, { actionHooks: fixture.actionHooks })) },
    })).ok()).toBe(true)
  } finally { fixture.dispose() }
  await page.addInitScript(() => localStorage.setItem('open-agricola-locale-v2', 'en'))
  await page.goto('/?page=game&player=p1&embedded=1&devMode=1')
  await expect(page.locator('.game-layout')).toBeVisible()
}

const tray = (page: Page) => page.getByRole('region', { name: 'Card targets' })
const farm = (page: Page) => page.locator('.game-layout__center .farm-grid')
const order = (page: Page) => page.locator('.game-layout__center [data-played-card-key]').evaluateAll(nodes => nodes.map(node => node.getAttribute('data-played-card-key')))
async function visibleTargets(page: Page) {
  await expect(tray(page)).toBeVisible()
  await expect.poll(() => page.locator('.farm-operation-area--with-card-targets').evaluate(node => {
    const bounds = node.getBoundingClientRect()
    const bar = document.querySelector('.interaction-bar')!.getBoundingClientRect()
    return bounds.top >= 0 && bounds.bottom <= bar.top
  })).toBe(true)
}
async function visibleFarmAnimalControls(page: Page) {
  const buttons = farm(page).locator('.pasture-controls button')
  await expect(buttons).not.toHaveCount(0)
  await expect.poll(() => buttons.evaluateAll(nodes => {
    const bar = document.querySelector('.interaction-bar')!.getBoundingClientRect()
    return nodes.flatMap(node => {
      const bounds = node.getBoundingClientRect()
      const enabled = node instanceof HTMLButtonElement && !node.disabled
      const hit = document.elementFromPoint(bounds.left + bounds.width / 2, bounds.top + bounds.height / 2)
      return bounds.top >= 0 && bounds.bottom <= bar.top && bounds.left >= 0 && bounds.right <= window.innerWidth && (!enabled || (hit && node.contains(hit)))
        ? []
        : [{ text: node.textContent, top: bounds.top, bottom: bounds.bottom, left: bounds.left, right: bounds.right }]
    })
  })).toEqual([])
}
async function goodsStayBelowAnimalPanels(page: Page) {
  const layers = await farm(page).locator('.pasture-info:has(.pasture-controls)').evaluateAll(panels => panels.flatMap(panel => {
    const area = panel.getBoundingClientRect()
    return [...document.querySelectorAll('.farm-grid .farm-space-goods')].flatMap(goods => {
      const box = goods.getBoundingClientRect()
      const [x, y] = [box.left + box.width / 2, box.top + box.height / 2]
      if (x < area.left || x > area.right || y < area.top || y > area.bottom) return []
      return [goods.contains(document.elementFromPoint(x, y)) ? 'above' : 'below']
    })
  }))
  expect([...new Set(layers)]).toEqual(['below'])
}
async function action(page: Page, id: string): Promise<SessionResponse> {
  const committed = page.waitForResponse(response => response.url().endsWith('/api/game/action'))
  await page.locator(`[data-action-id="${id}"] button`).first().click()
  const response: SessionResponse = await (await committed).json()
  expect(response.ok, response.error).toBe(true)
  return response
}
async function confirm(page: Page): Promise<SessionResponse> {
  const committed = page.waitForResponse(response => /\/api\/game\/(choice|commit-selection)$/.test(response.url()))
  const animalConfirm = page.locator('.interaction-reorg-panel').getByRole('button', { name: 'Confirm', exact: true })
  if (await animalConfirm.isVisible()) await animalConfirm.click()
  else await page.locator('.interaction-bar [data-choice-value="confirm"]').click()
  const response: SessionResponse = await (await committed).json()
  expect(response.ok, response.error).toBe(true)
  return response
}

for (const location of ['farmyard', 'card'] as const) {
  test(`Farm Cart sows and applies a yield bonus on an occupied ${location} field`, async ({ page, request }) => {
    await prepare(page, request, 'occupied-fields')
    await action(page, 'grain-utilization')
    const farmTile = farm(page).locator('[data-farm-tile-key="0-2"]')
    const seedChoices = location === 'farmyard' ? farmTile : tray(page)
    await seedChoices.locator('.sow-choice-button[title="Grain"]').click()

    const offered = await confirm(page)
    expect(offered.interaction).toMatchObject({
      stateId: 'wait', request: { kind: 'selection' }, promptParams: { triggerCardId: 'B115_TinsmithMaster' },
    })
    const bonusTarget = location === 'farmyard' ? farmTile : tray(page).locator('[data-card-field-position="-1-2113"]')
    await bonusTarget.click()
    if (location === 'farmyard') await expect(bonusTarget).toHaveClass(/position-selected/)
    else await expect(bonusTarget).toHaveAttribute('aria-pressed', 'true')

    const { state } = await confirm(page)
    const owner = state.players[0]!
    expect(owner.resources.grain).toBe(1)
    expect(owner.fields[0]!.stacks).toEqual(location === 'farmyard'
      ? [{ kind: 'grain', remaining: 4 }, { kind: 'vegetable', remaining: 2 }]
      : [{ kind: 'vegetable', remaining: 2 }])
    expect(owner.cardStates.B113_PatchCaregiver?.extraData?.cardFieldStacks).toEqual(location === 'card'
      ? [{ crop: 'vegetable', remaining: 2, below: [{ crop: 'grain', remaining: 4 }] }]
      : [{ crop: 'vegetable', remaining: 2 }])
  })
}

for (const viewport of [{ width: 375, height: 812 }, { width: 844, height: 390 }, { width: 1440, height: 900 }]) {
  test(`mixed farm and Card Field targets share the draft above controls at ${viewport.width}x${viewport.height}`, matrixVariant(viewport.width === 1440), async ({ page, request }) => {
    await page.setViewportSize(viewport)
    await prepare(page, request, 'sow')
    const beforeOrder = await order(page)
    await action(page, 'grain-utilization')
    await visibleTargets(page)
    await farm(page).locator('.sow-choice-button[title="Grain"]').click()
    await tray(page).locator('.sow-choice-button[title="Grain"]').click()
    const before: SessionResponse = await (await request.get(`${BACKEND_URL}/api/game/state`, { headers: browserRequestHeaders() })).json()
    expect(before.state.players[0]!.resources.grain).toBe(2)
    expect(before.state.players[0]!.fields[0]!.stacks).toEqual([])
    const sown = await confirm(page)
    expect(sown.state.players[0]!.resources.grain).toBe(2)
    expect(sown.state.players[0]!.fields[0]!.stacks).toEqual([])
    expect(sown.interaction).toMatchObject({
      stateId: 'wait', request: { kind: 'selection' }, promptParams: { minSelections: 0, triggerCardId: 'B115_TinsmithMaster' },
    })
    await expect(page.locator('.interaction-bar')).toContainText('Tinsmith Master')
    await visibleTargets(page)
    const slot = tray(page).locator('[data-card-field-position="-1-2113"]')
    await slot.click()
    await expect(slot).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('.played-card-slot [data-card-field-position="-1-2113"]')).toHaveCount(0)
    expect(await order(page)).toEqual(beforeOrder)
    await page.screenshot({ path: `output/playwright/farm-card-targets-sow-${viewport.width}.png` })
    const grown = await confirm(page)
    expect(grown.state.players[0]!.resources.grain).toBe(0)
    expect(grown.state.players[0]!.fields[0]!.stacks).toEqual([{ kind: 'grain', remaining: 3 }])
    expect(grown.state.players[0]!.cardStates.B113_PatchCaregiver?.extraData?.cardFieldStacks).toEqual([{ crop: 'grain', remaining: 4 }])
    await expect(tray(page)).toHaveCount(0)
    expect((await request.post(`${BACKEND_URL}/api/game/undo-action`, { headers: browserRequestHeaders() })).ok()).toBe(true)
    await page.reload()
    await expect(page.locator('.game-layout__center [data-played-card-key]')).toHaveCount(beforeOrder.length)
    await expect(tray(page)).toHaveCount(0)
    expect(await order(page)).toEqual(beforeOrder)
  })

  test(`farm and card animal controls share each zone at ${viewport.width}x${viewport.height}`, matrixVariant(viewport.width === 1440), async ({ page, request }) => {
    await page.setViewportSize(viewport)
    await prepare(page, request, 'animals')
    const beforeOrder = await order(page)
    const collected = await action(page, 'sheep-market')
    expect(collected.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'animal-reorg' } })
    await visibleTargets(page)
    await visibleFarmAnimalControls(page)
    await goodsStayBelowAnimalPanels(page)
    const pastureSheep = farm(page).locator('[data-farm-tile-key="0-2"] .pasture-control-row').filter({ hasText: 'Sheep' })
    await pastureSheep.getByRole('button', { name: '-', exact: true }).click()
    await expect(pastureSheep.locator('.pasture-control-value')).toHaveText('1')
    await pastureSheep.getByRole('button', { name: '+', exact: true }).click()
    await expect(pastureSheep.locator('.pasture-control-value')).toHaveText('2')
    const houseCattle = farm(page).getByTestId('room-animal-2-0').locator('.pasture-control-row').filter({ hasText: 'Cattle' })
    await houseCattle.getByRole('button', { name: '-', exact: true }).click()
    await expect(houseCattle.locator('.pasture-control-value')).toHaveText('0')
    await houseCattle.getByRole('button', { name: '+', exact: true }).click()
    await expect(houseCattle.locator('.pasture-control-value')).toHaveText('1')
    const nearby = tray(page).locator('[data-card-animal-zone="card:C011_WildlifeReserve"]')
    const body = page.locator('.played-card-slot[data-played-card-key="minor:C011_WildlifeReserve"]')
    await nearby.getByRole('button', { name: 'Remove Sheep' }).click()
    await expect(body.getByRole('button', { name: 'Remove Sheep' })).toBeDisabled()
    await body.getByRole('button', { name: 'Add Sheep' }).click()
    await expect(nearby.getByRole('button', { name: 'Remove Sheep' })).toBeEnabled()
    await page.getByRole('button', { name: 'Return to current action' }).click()
    await visibleTargets(page)
    await visibleFarmAnimalControls(page)
    const before: SessionResponse = await (await request.get(`${BACKEND_URL}/api/game/state`, { headers: browserRequestHeaders() })).json()
    expect(before.state.players[0]!.pastures[0]!.animalCount).toBe(1)
    expect(before.state.players[0]!.cardStates.C011_WildlifeReserve?.extraData?.animalCounts).toEqual({ boar: 1 })
    expect(await order(page)).toEqual(beforeOrder)
    await page.screenshot({ path: `output/playwright/farm-card-targets-animals-${viewport.width}.png` })
    const assigned = await confirm(page)
    expect(assigned.state.players[0]!.pastures[0]!.animalCount).toBe(2)
    expect(assigned.state.players[0]!.cardStates.C011_WildlifeReserve?.extraData?.animalCounts).toEqual({ sheep: 1, boar: 1 })
    expect(assigned.state.events.some(event => event.type === 'farm.animalDiscarded')).toBe(false)
    await expect(tray(page)).toHaveCount(0)
  })
}
