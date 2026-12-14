import { expect, it, onTestFinished } from 'vitest'
import type { GameState } from '../../shared/contract/types'
import { createWorkSession, forkSession } from './_helpers/session-fixtures'
import { orderReactionsManually, resolveNonSkipChoice, resolveSkipChoice, resolveTriggerIfPresent } from './_helpers/trigger-select'

const TERRAIN = 'moor-special-1-2-terrain'
const MOOR = { row: 0, col: 2 }
const FOREST = { row: 0, col: 3 }
const CULTIVATOR = 'D104_Cultivator'
const COUNTER = 'C172_FieldCounter'

function setup(configure: (state: GameState) => void) {
  const session = createWorkSession({
    seed: 1293,
    options: { enableFarmersOfTheMoor: true, allowIncompleteFarmersOfTheMoorMinorDeal: true },
    configure(state) {
      state.round = 8
      const player = state.players[0]!
      Object.assign(player.resources, { food: 0, wood: 0, fuel: 0, stone: 0 })
      player.rooms = 3
      player.roomTiles = [{ row: 1, col: 0 }, { row: 2, col: 0 }, { row: 2, col: 1 }]
      player.farmTerrain = [{ ...MOOR, kind: 'moor' }, { ...FOREST, kind: 'forest' }]
      configure(state)
    },
  })
  onTestFinished(() => session.dispose())
  return session
}

it.each([true, false])('Cultivator counts newly obtained fields while plow rewards only count plows (Deep Plow = %s)', exchange => {
  const session = setup(state => {
    state.players[0]!.minorPlayed = ['M042_DeepPlow']
    state.players[0]!.occupationPlayed = [CULTIVATOR, 'B177_StoneClawer']
    state.players[1]!.occupationPlayed = [COUNTER]
  })
  const offer = session.takeAction(0, 'farmland')
  expect(offer.interaction).toMatchObject({ sourceCard: 'M042_DeepPlow' })
  if (exchange) {
    const select = resolveNonSkipChoice(session, offer)
    expect(select.interaction).toMatchObject({ request: { kind: 'selection' } })
    const exchanged = session.commitSelectionChoice(0, { positions: [MOOR] })
    expect(exchanged.ok, exchanged.error).toBe(true)
    expect(exchanged.state.players[0]).toMatchObject({ fields: [MOOR], resources: { food: 1, wood: 1, stone: 0 } })
  } else {
    expect(resolveSkipChoice(session, offer).ok).toBe(true)
  }
  const result = session.commitSelectionChoice(0, { tile: { row: 0, col: 1 } })
  expect(result.ok, result.error).toBe(true)
  const fields = exchange ? 2 : 1
  expect(result.state.players[0]!.fields).toHaveLength(fields)
  expect(result.state.players[0]!.resources).toMatchObject({ food: fields, wood: fields, stone: 1 })
  expect(result.state.players[1]!.cardStates[COUNTER]?.counters?.food).toBe(1)
})

it.each(['slash-and-burn', 'cut-peat', 'fell-trees'] as const)('Cultivator checks for an actual new field on %s', action => {
  const session = setup(state => {
    state.players[0]!.occupationPlayed = [CULTIVATOR, 'B177_StoneClawer']
    state.players[1]!.occupationPlayed = [COUNTER]
  })
  const result = session.takeSpecialAction(0, TERRAIN, action, { tile: action === 'cut-peat' ? MOOR : FOREST })
  expect(result.ok, result.error).toBe(true)
  const fields = action === 'slash-and-burn' ? 1 : 0
  expect(result.state.players[0]!.fields).toHaveLength(fields)
  expect(result.state.players[0]!.resources).toMatchObject({
    food: fields, wood: action === 'fell-trees' ? 2 : fields, stone: 0,
  })
  expect(result.state.players[1]!.cardStates[COUNTER]?.counters?.food ?? 0).toBe(0)
})

const BIRCH = 'M116_MoorBirchTrees'
const SHAVING_HORSE = 'A048_ShavingHorse'
const WOLF = 'E103_Wolf'

for (const action of ['cut-peat', 'fell-trees'] as const) {
  const peat = action === 'cut-peat'
  const tile = peat ? MOOR : FOREST
  const fuel = peat ? 3 : 0

  it.each([
    { wood: 2, exchange: 'none', final: 4, food: 0 },
    { wood: 3, exchange: 'accept', final: 4, food: 3 },
    { wood: 4, exchange: 'decline', final: 6, food: 0 },
    { wood: 5, exchange: 'mandatory', final: 6, food: 3 },
  ])(`Shaving Horse after ${action} with $wood wood in supply ($exchange)`, ({ wood, exchange, final, food }) => {
    const session = setup(state => {
      state.players[0]!.minorPlayed = peat ? [BIRCH, SHAVING_HORSE] : [SHAVING_HORSE]
      state.players[0]!.resources.wood = wood
    })
    let result = session.takeSpecialAction(0, TERRAIN, action, { tile })
    if (exchange === 'accept' || exchange === 'decline') {
      expect(result.interaction).toMatchObject({ sourceCard: SHAVING_HORSE, request: { kind: 'choice' } })
      expect(result.state.players[0]!.resources).toMatchObject({ wood: wood + 2, food: 0, fuel })
      result = exchange === 'accept' ? resolveNonSkipChoice(session, result) : resolveSkipChoice(session, result)
    }
    expect(result.ok, result.error).toBe(true)
    expect(result.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
    expect(result.state.players[0]!.resources).toMatchObject({ wood: final, food, fuel })
    const gains = result.state.events.filter(event => event.type === 'resource.moved' && event.sourceActionId === action)
    expect(gains).toMatchObject([{
      from: { kind: 'supply' }, reason: 'gain', resources: peat ? { wood: 2, fuel: 3 } : { wood: 2 },
    }])
  })

  it.each([true, false])(`Wolf can take its top wood once after ${action} (accept = %s)`, accept => {
    const session = setup(state => {
      const player = state.players[0]!
      player.minorPlayed = peat ? [BIRCH] : []
      player.occupationPlayed = [WOLF]
      player.cardStates[WOLF] = { stack: ['clay', 'wood'] }
    })
    const offer = session.takeSpecialAction(0, TERRAIN, action, { tile })
    expect(offer.interaction).toMatchObject({ sourceCard: WOLF, request: { kind: 'choice' } })
    expect(offer.state.players[0]!.resources).toMatchObject({ wood: 2, boar: 0, fuel })
    const result = accept ? resolveNonSkipChoice(session, offer) : resolveSkipChoice(session, offer)
    expect(result.ok, result.error).toBe(true)
    expect(result.state.players[0]!.resources).toMatchObject({ wood: accept ? 3 : 2, boar: accept ? 1 : 0, fuel })
    expect(result.state.players[0]!.cardStates[WOLF]!.stack).toEqual(accept ? ['clay'] : ['clay', 'wood'])
    expect(result.interaction).toMatchObject({ request: { kind: accept ? 'animal-reorg' : 'confirm-next-player' } })
  })
}

it('Cut Peat without wood does not trigger Wolf or Shaving Horse even at seven wood', () => {
  const session = setup(state => {
    const player = state.players[0]!
    player.minorPlayed = [SHAVING_HORSE]
    player.occupationPlayed = [WOLF]
    player.cardStates[WOLF] = { stack: ['wood'] }
    player.resources.wood = 7
  })
  const result = session.takeSpecialAction(0, TERRAIN, 'cut-peat', { tile: MOOR })
  expect(result.ok, result.error).toBe(true)
  expect(result.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  expect(result.state.players[0]!.resources).toMatchObject({ wood: 7, food: 0, boar: 0, fuel: 3 })
})

it('restores a shared wood reaction window, then undoes and retries the whole special action', () => {
  const session = setup(state => {
    orderReactionsManually(state)
    const owner = state.players[0]!
    owner.minorPlayed = [BIRCH, SHAVING_HORSE]
    owner.occupationPlayed = [WOLF]
    owner.cardStates[WOLF] = { stack: ['clay', 'wood'] }
    owner.resources.wood = 3
  })
  const pending = session.takeSpecialAction(0, TERRAIN, 'cut-peat', { tile: MOOR })
  expect(pending.interaction).toMatchObject({ request: { kind: 'select-trigger' } })
  const restored = forkSession(session)
  onTestFinished(() => restored.dispose())
  const first = resolveTriggerIfPresent(restored, restored.getState(), SHAVING_HORSE)
  const paid = resolveNonSkipChoice(restored, first)
  const wolf = resolveTriggerIfPresent(restored, paid, WOLF)
  const declined = resolveSkipChoice(restored, wolf)
  expect(declined.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  expect(declined.state.players[0]!.resources).toMatchObject({ wood: 4, food: 3, fuel: 3, boar: 0 })
  const undone = restored.undoAction(0)
  expect(undone.ok, undone.error).toBe(true)
  expect(undone.state.players[0]!.resources).toMatchObject({ wood: 3, food: 0, fuel: 0 })
  expect(undone.state.players[0]!.farmTerrain).toContainEqual({ ...MOOR, kind: 'moor' })
  const retried = restored.takeSpecialAction(0, TERRAIN, 'cut-peat', { tile: MOOR })
  const passed = resolveSkipChoice(restored, retried)
  expect(passed.ok, passed.error).toBe(true)
  expect(passed.state.players[0]!.resources).toMatchObject({ wood: 5, food: 0, fuel: 3, boar: 0 })
  expect(passed.state.events.filter(event => event.type === 'resource.moved' && event.sourceActionId === 'cut-peat')).toHaveLength(1)
})
