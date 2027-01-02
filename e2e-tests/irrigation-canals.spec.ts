// @covers client/components/board/
// @covers shared/irrigation/
import { devices, expect, test, type APIRequestContext, type Page, type TestInfo } from '@playwright/test'
import { canalsForLevel, mill, offerMills, ownMill, playFromHand } from '../server/__tests__/_helpers/irrigation-fixtures'
import { createWorkSession, revealRoundSpaces } from '../server/__tests__/_helpers/session-fixtures'
import type { GameSession } from '../server/game/authoritative-session'
import { serializeSessionSnapshot } from '../shared/session/serialization'
import { addWorkerRef } from '../shared/domain/space'
import type { GameState, SessionResponse } from '../shared/contract/types'
import { browserRequestHeaders, BACKEND_URL } from './fixtures'

const oneCanal = (state: GameState) => {
  state.players[0]!.resources.wood = 5
  state.players[0]!.canals = ['H-2-4']
  state.players[0]!.fenceSegments = [{ edge: 'H-2-4', type: 'fence', source: { kind: 'own', ownerPlayerId: 'p1' } }]
}

async function prepare(
  page: Page,
  request: APIRequestContext,
  options: { playerCount: number; moor?: boolean },
  configure: (state: GameState) => void = oneCanal,
  play: (session: GameSession) => void = () => {},
) {
  const setup = {
    playerCount: options.playerCount,
    enableFarmersOfTheMoor: options.moor === true,
    allowIncompleteFarmersOfTheMoorMinorDeal: options.moor === true,
  }
  expect((await request.post(`${BACKEND_URL}/api/game/new-sandbox`, {
    headers: browserRequestHeaders(), data: { ...setup, seed: 73, customCardIds: [] },
  })).ok()).toBe(true)
  const fixture = createWorkSession({ seed: 73, options: { ...setup, enableIrrigation: true }, configure })
  try {
    play(fixture)
    expect((await request.post(`${BACKEND_URL}/api/game/load`, { headers: browserRequestHeaders(),
      data: { state: fixture.withCtx(() => serializeSessionSnapshot(fixture.state, fixture)) },
    })).ok()).toBe(true)
  } finally { fixture.dispose() }
  await page.addInitScript(value => localStorage.setItem('open-agricola-locale-v2', value), 'en')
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

for (const [card, rounds] of [
  ['W058_IrrigationPlan', [2, 3]],
  ['W079_RiverPaling', [3, 5, 7]],
] as const) {
  test(`shows the reserved canals from ${card} on the right round spaces`, async ({ page, request }, testInfo) => {
    await page.setViewportSize({ width: 1440, height: 1400 })
    const scheduledSpaces: string[] = []
    await prepare(page, request, { playerCount: 2 }, state => {
      for (const round of rounds) scheduledSpaces.push(state.roundActionOrder[round - 1]!)
      const owner = state.players[0]!
      owner.minorHand = [card, '__test_placeholder__']
      owner.occupationPlayed = ['A090_PlowDriver', 'A091_ShiftingCultivator', 'A092_AdoptiveParents']
      owner.resources.food = 3
    }, session => {
      const { interaction } = playFromHand(session, card)
      if (card === 'W058_IrrigationPlan' && interaction.stateId === 'wait') {
        const two = interaction.request.options?.find(option => option.effectPreview?.resourcesPaid?.food === 2)
        expect(session.resolveChoice(0, two!.value).ok).toBe(true)
      }
    })
    const board = page.locator('.action-board')
    const marker = board.locator(`.future-effect-owner[data-owner-player="p1"] [data-source-card="${card}"] .res-icon-canal`)
    await expect(marker).toHaveCount(rounds.length)
    for (const space of scheduledSpaces) {
      await expect(board.locator(`.turn-action-container [data-action-id="${space}"] .res-icon-canal`)).toBeVisible()
    }
    const menu = page.getByRole('button', { name: 'Menu', exact: true })
    await menu.click()
    await page.getByRole('checkbox', { name: 'Dev Mode' }).click()
    await menu.click()
    await expect(marker).toHaveCount(rounds.length)
    for (const round of rounds) {
      const slot = board.locator('.turn-action-container').filter({ has: page.locator('.turn-round').filter({ hasText: new RegExp(`^${round}$`) }) })
      await expect(slot.locator(`[data-source-card="${card}"] .resource-inline-item`)).toHaveText('1')
      await expect(slot.locator('.res-icon-canal')).toBeVisible()
    }
    await board.screenshot({ path: testInfo.outputPath(`${card}-schedule.png`) })
    await marker.first().click()
    const dialog = page.locator('.future-effects-list')
    await expect(dialog).toContainText('Optional: Build 1 canal(s)')
    await dialog.screenshot({ path: testInfo.outputPath(`${card}-details.png`) })
  })
}

test('requires both canals after paying for Expansion Ditches on Vegetable Seeds', async ({ page, request }) => {
  await prepare(page, request, { playerCount: 2 }, state => {
    revealRoundSpaces(state, 'vegetable-seeds')
    state.players[0]!.minorPlayed = ['W088_ExpansionDitches']
    state.players[0]!.resources.food = 2
  }, session => {
    const { interaction } = session.takeAction(0, 'vegetable-seeds')
    if (interaction.stateId !== 'wait') throw new Error('Expected an optional canal build')
    const offer = interaction.request.options?.find(option => option.sourceCard === 'W088_ExpansionDitches')
    expect(session.resolveChoice(0, offer!.value).ok).toBe(true)
  })
  const confirm = page.locator('.interaction-bar [data-choice-value="confirm"]')
  await edge(page, 'H-1-4').locator('button').click()
  await expect(confirm).toBeDisabled()
  await edge(page, 'H-1-3').locator('button').click()
  const built = await sendAndRead(page, '/api/game/commit-selection', () => confirm.click())
  expect(built.ok, built.error).toBe(true)
  expect(built.state.players[0]).toMatchObject({ canals: ['H-1-4', 'H-1-3'], resources: { food: 0, vegetable: 1 } })
})

test('takes canals away and lays them again, each step with its own selection', async ({ page, request }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  const card = 'W111_CanalRealignment'
  await prepare(page, request, { playerCount: 2 }, state => {
    state.players[0]!.minorHand = [card]
    state.players[0]!.canals = ['H-1-4', 'H-1-3', 'H-1-2']
    state.players[1]!.canals = ['H-1-4', 'H-1-3', 'H-1-2']
  }, session => {
    const { interaction } = playFromHand(session, card)
    if (interaction.stateId === 'wait' && interaction.request.kind === 'choice') {
      expect(session.resolveChoice(0, interaction.request.options.find(({ value }) => value !== '__skip__')!.value).ok).toBe(true)
    }
  })
  const confirm = page.locator('.interaction-bar [data-choice-value="confirm"]')
  await expect(confirm).toBeDisabled()
  await expect(edge(page, 'V-0-4').locator('button')).toHaveCount(0)
  await edge(page, 'H-1-3').locator('button').click()
  await edge(page, 'H-1-2').locator('button').click()
  await farm(page).screenshot({ path: testInfo.outputPath('irrigation-canals-remove.png') })
  const removed = await sendAndRead(page, '/api/game/commit-selection', () => confirm.click())
  expect(removed.ok, removed.error).toBe(true)

  await expect(water(page, 'H-1-2')).toHaveCount(0)
  await expect(water(page, 'H-1-4')).toHaveAttribute('data-water', 'canal')
  await edge(page, 'V-0-4').locator('button').click()
  await expect(confirm).toBeDisabled()
  await edge(page, 'V-1-4').locator('button').click()
  await expect(confirm).toBeEnabled()
  await farm(page).screenshot({ path: testInfo.outputPath('irrigation-canals-replace.png') })
  const laid = await sendAndRead(page, '/api/game/commit-selection', () => confirm.click())
  expect(laid.ok, laid.error).toBe(true)
  expect(laid.state.players[0]!.canals).toEqual(['H-1-4', 'V-0-4', 'V-1-4'])
  await expect(water(page, 'V-1-4')).toHaveAttribute('data-water', 'canal')
  await expect(water(page, 'H-1-3')).toHaveCount(0)
  await farm(page).screenshot({ path: testInfo.outputPath('irrigation-canals-moved.png') })
})

test('shows every Irrigation space in a five-player game with Farmers of the Moor', async ({ page, request }, testInfo) => {
  await page.setViewportSize({ width: 1920, height: 1100 })
  await prepare(page, request, { playerCount: 5, moor: true })
  const spaceIds = ['copse-56', 'moor-infirmary', 'fruit-seeds', 'irrigation', 'trenching', 'fruit-utilization', 'farm-expansion']
  const boxes = await Promise.all(spaceIds.map(async id => {
    const box = await page.locator(`.action-board [data-action-id="${id}"]`).boundingBox()
    if (!box) throw new Error(`${id} is not on the board`)
    return box
  }))
  const [copse, infirmary, ...irrigationBoard] = boxes
  const farmExpansion = irrigationBoard.pop()!
  const acrossBoards = [copse!, infirmary!, irrigationBoard[0]!, farmExpansion]
  for (const [index, box] of acrossBoards.slice(1).entries()) expect(box.x).toBeGreaterThan(acrossBoards[index]!.x + acrossBoards[index]!.width)
  for (const [index, box] of irrigationBoard.slice(1).entries()) expect(box.y).toBeGreaterThan(irrigationBoard[index]!.y + irrigationBoard[index]!.height)
  await page.locator('.action-board').screenshot({ path: testInfo.outputPath('irrigation-five-players.png') })
})

test.describe('phone', () => {
  const { defaultBrowserType: _browser, ...phone } = devices['iPhone 13']
  test.use(phone)

  test('builds canals by touch', async ({ page, request }, testInfo) => {
    await prepare(page, request, { playerCount: 2 })
    await buildTwoCanals(page, testInfo)
  })

  test('plants, presses and cuts fruit trees by touch', async ({ page, request }, testInfo) => {
    await prepare(page, request, { playerCount: 2 }, orchard)
    await plantPressAndCut(page, testInfo)
  })

  test('keeps the crops and the food of a watered field apart and on its tile', async ({ page, request }) => {
    await prepare(page, request, { playerCount: 2 }, state => {
      state.players[0]!.canals = ['H-1-4']
      state.players[0]!.fields = [{ row: 0, col: 4, stacks: [{ kind: 'grain', remaining: 3 }], food: 2 }]
    })
    const tile = farm(page).locator('[data-farm-tile-key="0-4"]')
    const boxes = async (selector: string) => Promise.all((await tile.locator(selector).all()).map(async entry => (await entry.boundingBox())!))
    await expect(tile.locator('.field-food')).toHaveText('2')
    const bounds = (await tile.boundingBox())!
    const [food] = await boxes('.field-food')
    const crops = await boxes('.field-crop-icon')
    expect(crops).toHaveLength(3)
    for (const crop of crops) {
      expect(crop.y).toBeGreaterThanOrEqual(bounds.y)
      expect(crop.y + crop.height).toBeLessThanOrEqual(bounds.y + bounds.height)
      expect(food!.x + food!.width).toBeLessThanOrEqual(crop.x)
    }
  })
})

test('sows only the watered field and moves animals to a watered pasture', async ({ page, request }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await prepare(page, request, { playerCount: 2, moor: true }, state => {
    revealRoundSpaces(state, 'grain-utilization')
    const [player] = state.players
    Object.assign(player!.resources, { grain: 2, food: 10, sheep: 2 })
    player!.farmTerrain = []
    player!.canals = ['H-1-4']
    player!.fields = [{ row: 0, col: 1, stacks: [] }, { row: 0, col: 4, stacks: [] }]
    player!.pastures = [
      { id: 'wet', tiles: [{ row: 1, col: 4 }], animalType: null, animalCount: 0 },
      { id: 'dry', tiles: [{ row: 2, col: 2 }], animalType: 'sheep', animalCount: 2 },
    ]
    player!.fenceSegments = ['H-1-4', 'H-2-4', 'V-1-4', 'V-1-5', 'H-2-2', 'H-3-2', 'V-2-2', 'V-2-3'].map(edge => (
      { edge, type: 'fence', source: { kind: 'own', ownerPlayerId: 'p1' } }))
  })
  const tile = (key: string) => farm(page).locator(`[data-farm-tile-key="${key}"]`)

  const opened = await sendAndRead(page, '/api/game/action', () => page.locator('.action-board [data-action-id="grain-utilization"] button').first().click())
  expect(opened.ok, opened.error).toBe(true)
  await expect(tile('0-4').getByRole('radiogroup')).toBeVisible()
  await expect(tile('0-1').getByRole('radiogroup')).toHaveCount(0)
  await tile('0-4').getByTitle('Grain').click()
  const sown = await sendAndRead(page, '/api/game/commit-selection', () => page.locator('.interaction-bar [data-choice-value="confirm"]').click())
  expect(sown.ok, sown.error).toBe(true)
  await expect(tile('0-4').locator('.field-food')).toHaveText('2')
  await farm(page).screenshot({ path: testInfo.outputPath('irrigation-sown.png') })

  const moving = await sendAndRead(page, '/api/game/anytime', () => page.locator('.anytime-bar').getByRole('button', { name: 'Reorganize Animals' }).click())
  expect(moving.ok, moving.error).toBe(true)
  await expect(page.locator('.interaction-bar')).toContainText('Animals breed only in pastures with water')
  await page.screenshot({ path: testInfo.outputPath('irrigation-rearrange.png') })
})

const orchard = (state: GameState) => {
  const [player] = state.players
  Object.assign(player!.resources, { fruit: 3, wood: 0 })
  player!.improvements.push('Major_Fireplace1')
  player!.farmTerrain = player!.farmTerrain && []
  player!.canals = ['H-1-4']
  player!.fruitTrees = [{ row: 0, col: 4, wood: 4 }]
}

async function plantPressAndCut(page: Page, testInfo: TestInfo) {
  const tile = (key: string) => farm(page).locator(`[data-farm-tile-key="${key}"]`)
  const confirm = page.locator('.interaction-bar [data-choice-value="confirm"]')
  await expect(tile('0-4').locator('.farm-fruit-tree')).toHaveAttribute('data-tree-wood', '4')
  await page.locator('.action-board').screenshot({ path: testInfo.outputPath('irrigation-fruit-board.png') })

  await sendAndRead(page, '/api/game/action', () => page.locator('.action-board [data-action-id="fruit-utilization"] button').first().click())
  await page.screenshot({ path: testInfo.outputPath('irrigation-fruit-choice.png') })
  await sendAndRead(page, '/api/game/choice', () => page.locator('.interaction-bar').getByRole('button', { name: /Plant/ }).click())
  await expect(tile('0-3')).toHaveClass(/position-selectable/)
  await expect(tile('0-2')).not.toHaveClass(/position-selectable/)
  await tile('0-3').click()
  await tile('0-2').click()
  await farm(page).screenshot({ path: testInfo.outputPath('irrigation-fruit-planting.png') })
  await tile('0-3').click()
  await expect(tile('0-2')).not.toHaveClass(/position-selected/)
  await tile('0-3').click()
  await tile('0-2').click()
  const planted = await sendAndRead(page, '/api/game/commit-selection', () => confirm.click())
  expect(planted.ok, planted.error).toBe(true)
  await expect(tile('0-2').locator('.farm-fruit-tree')).toHaveAttribute('data-tree-wood', '1')

  const pressed = await sendAndRead(page, '/api/game/choice', () => page.locator('.interaction-bar [data-choice-value]:not([data-choice-value="__skip__"])').first().click())
  expect(pressed.state.players[0]!.resources).toMatchObject({ fruit: 0, cider: 2 })

  const folded = page.getByRole('button', { name: /^Anytime Actions/ })
  if (await folded.isVisible()) await folded.click()
  await sendAndRead(page, '/api/game/anytime', () => page.getByRole('button', { name: 'Cut Down Fruit Trees' }).click())
  await tile('0-4').click()
  const cut = await sendAndRead(page, '/api/game/commit-selection', () => confirm.click())
  expect(cut.state.players[0]).toMatchObject({ resources: { wood: 4 }, fruitTrees: [{ row: 0, col: 3, wood: 1 }, { row: 0, col: 2, wood: 1 }] })
  await expect(tile('0-4').locator('.farm-fruit-tree')).toHaveCount(0)
  await page.screenshot({ path: testInfo.outputPath('irrigation-fruit-cut.png') })
}

test('plants, presses and cuts on a desktop with Farmers of the Moor', async ({ page, request }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await prepare(page, request, { playerCount: 2, moor: true }, orchard)
  await plantPressAndCut(page, testInfo)
})

test('pays cider to join a person on an empty Forest with Farmers of the Moor', async ({ page, request }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await prepare(page, request, { playerCount: 2, moor: true }, state => {
    const friend = state.players[1]!
    const forest = state.actionSpaces.find(({ id }) => id === 'forest')!
    friend.workers[0]!.location = { type: 'actionSpace', spaceId: forest.id }
    addWorkerRef(forest, friend.id, friend.workers[0]!.id)
    forest.resources.wood = 0
    state.players[0]!.resources.wood = 0
  })
  const forest = page.locator('.action-board [data-action-id="forest"]')
  const opened = await sendAndRead(page, '/api/game/action', () => forest.locator('button').first().click())
  expect(opened.ok, opened.error).toBe(true)
  const cider = page.locator('.interaction-bar').getByRole('button', { name: 'Pay 1 cider to join at Forest' })
  await expect(cider).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('irrigation-cider-choice.png') })
  const joined = await sendAndRead(page, '/api/game/choice', () => cider.click())
  expect(joined.ok, joined.error).toBe(true)
  expect(joined.state.players[0]!.resources).toMatchObject({ cider: 0, wood: 3 })
  expect(joined.state.actionSpaces.find(({ id }) => id === 'forest')!.takenBy).toHaveLength(2)
  await expect(page.locator('body')).toContainText(/drinks 1 cider with .+ at Forest\. Each draws 1 minor improvement/)
  await page.screenshot({ path: testInfo.outputPath('irrigation-cider-joined.png') })
})

test('builds a mill on a chosen farm space and changes the covered action space', async ({ page, request }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await prepare(page, request, { playerCount: 2, moor: true }, state => {
    const [player] = state.players
    revealRoundSpaces(state, 'major-improvement')
    ownMill(state, 0, 'Fiber', 'reed-bank', { tile: { row: 1, col: 4 }, goods: { food: 2, reed: 1 } })
    ownMill(state, 1, 'Wood', 'forest')
    ownMill(state, 1, 'Common', 'day-laborer', { tile: { row: 1, col: 4 } })
    ownMill(state, 1, 'Brine', 'fishing', { tile: { row: 2, col: 4 } })
    offerMills(state, 'Pug', 'Furrow')
    player!.farmTerrain = []
    player!.canals = canalsForLevel(3)
    Object.assign(player!.resources, { wood: 1, clay: 1 })
  })
  const space = (id: string) => page.locator(`.action-board [data-action-id="${id}"]`)
  await expect(space('forest').locator('.action-space-mill')).toBeVisible()
  await expect(space('clay-pit').locator('.action-space-mill')).toHaveCount(0)
  await expect(farm(page).locator('[data-farm-tile-key="1-4"] .farm-mill-goods')).toHaveText('21')
  await page.screenshot({ path: testInfo.outputPath('irrigation-mills-before.png') })

  const opened = await sendAndRead(page, '/api/game/action', () => space('major-improvement').locator('button').first().click())
  expect(opened.ok, opened.error).toBe(true)
  const card = page.locator(`.major-row [data-card-anchor="${mill('Pug')}"]`).first()
  await expect(card).toBeVisible()
  await page.locator('.major-row').screenshot({ path: testInfo.outputPath('irrigation-mills-supply.png') })
  const chosen = await sendAndRead(page, '/api/game/choice', () => card.click())
  expect(chosen.ok, chosen.error).toBe(true)
  await farm(page).locator('[data-farm-tile-key="0-4"]').click()
  const built = await sendAndRead(page, '/api/game/commit-selection', () => page.locator('.interaction-bar [data-choice-value="confirm"]').click())
  expect(built.ok, built.error).toBe(true)
  await expect(farm(page).locator('[data-farm-tile-key="0-4"] .farm-mill-level')).toHaveText('3')
  await expect(space('clay-pit').locator('.action-space-mill')).toBeVisible()
  await expect(space('clay-pit').locator('.gain-amount')).toHaveText('2')
  await space('forest').hover()
  await page.screenshot({ path: testInfo.outputPath('irrigation-mills-after.png') })
})
