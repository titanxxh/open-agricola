import assert from 'node:assert/strict'
import { describe, expect, it, onTestFinished } from 'vitest'
import { createPartialTakeFromSpaceLeaf } from '../../shared/cards/helpers/partial-take'
import { takeMajorImprovementFromSupply } from '../../shared/cards/major/supply'
import type { ActionFlow } from '../../shared/contract/types'
import { positionKey } from '../../shared/domain/farm'
import { confirmPlayerSwitch } from './_helpers/pending-confirms'
import { createWorkSession } from './_helpers/session-fixtures'
import { expectCardEffectBeforeHostCollect } from './_helpers/space-use-order'
import { expectWait, resolveNonSkipChoice } from './_helpers/trigger-select'

const TREE = 'D116_TreeInspector'
const GUARDIAN = 'B138_ForestGuardian'
const PLOWSMITH = 'D169_Plowsmith'
const HORSES = 'M117_DraughtHorses'
const MILL = 'M118_TimberMill'
const TAKE = 'TEST_TakeWood'

const setup = (spaceId: string, wood: number, cards: string[], flow?: ActionFlow) => {
  const moor = cards.includes(HORSES) || cards.includes(MILL)
  const session = createWorkSession({
    options: moor
      ? { playerCount: 2, enableFarmersOfTheMoor: true, allowIncompleteFarmersOfTheMoorMinorDeal: true }
      : { playerCount: 5 },
    cardImpls: flow ? {
      [TAKE]: {
        listeners: [{
          id: TAKE, cardIds: [TAKE], actions: ['anytime'], phases: ['anytime'],
          handler: () => ({ flow, sourceCard: TAKE }),
        }],
      },
    } : undefined,
    configure(state) {
      state.round = 9
      const player = state.players[0]!
      player.occupationPlayed = [TREE]
      Object.assign(player.resources, { wood: 0, food: 2 })
      state.players[1]!.resources.food = 2
      if (moor) {
        player.minorPlayed = [...cards]
        if (cards.includes(HORSES)) {
          player.resources.horse = 1
          player.houseAnimals = { [positionKey(player.roomTiles[0]!)]: 'horse' }
        }
      } else {
        state.players[1]!.occupationPlayed = cards
      }
      if (flow) player.minorPlayed.push(TAKE)
      if (flow && !moor) {
        player.occupationPlayed.push('A116_WoodCutter', 'B108_OvenFiringBoy')
        player.minorPlayed.push('D039_TruffleSlicer')
        player.improvements = ['Major_Fireplace1']
        takeMajorImprovementFromSupply(state, 'Major_Fireplace1')
        Object.assign(player.resources, { boar: 1, grain: 1 })
        player.houseAnimals = { [positionKey(player.roomTiles[0]!)]: 'boar' }
      }
    },
  })
  onTestFinished(() => session.dispose())
  session.state.actionSpaces.find(space => space.id === spaceId)!.resources.wood = wood
  return session
}

describe.each(['forest', TREE])('wood collected from %s', spaceId => {
  it.each([4, 5])('B138 checks the threshold before collecting %i wood', wood => {
    const result = setup(spaceId, wood, [GUARDIAN]).takeAction(0, spaceId)
    expect(result.ok, result.error).toBe(true)
    expect(result.state.players[0]!.resources).toMatchObject({ wood, food: wood === 5 ? 1 : 2 })
    expect(result.state.players[1]!.resources.food).toBe(wood === 5 ? 3 : 2)
    if (wood === 5) expectCardEffectBeforeHostCollect(result, { cardId: GUARDIAN, spaceId, type: 'resource.moved' })
  })

  it('D169 lets the opponent pay one food to plow after four wood', () => {
    const session = setup(spaceId, 4, [PLOWSMITH])
    const result = session.takeAction(0, spaceId)
    expect(result.state.players[0]!.resources.wood).toBe(4)
    expect(result.interaction).toMatchObject({ request: { kind: 'confirm-player-switch' } })
    const offer = confirmPlayerSwitch(session)
    expect(offer.interaction).toMatchObject({ sourceCard: PLOWSMITH, playerIndex: 1 })
    const { request } = expectWait(resolveNonSkipChoice(session, offer)).interaction
    assert(request.kind === 'farm-select' && request.farm.farmType === 'plow')
    const tile = request.farm.selectableTiles[0]
    assert(tile)
    const plowed = session.commitSelectionChoice(1, { tile })
    expect(plowed.ok, plowed.error).toBe(true)
    expect(plowed.state.players[1]!.resources.food).toBe(1)
    expect(plowed.state.players[1]!.fields).toHaveLength(1)
  })

  it.each([[2, 0], [3, 1], [4, 2]])('M117 offers the right bonus for %i wood', (wood, bonus) => {
    const session = setup(spaceId, wood, [HORSES])
    const result = session.takeAction(0, spaceId)
    expect(result.state.players[0]!.resources).toMatchObject({ wood, food: 2 })
    if (!bonus) {
      expect(result.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
      return
    }
    expect(result.interaction).toMatchObject({ sourceCard: HORSES })
    const paid = resolveNonSkipChoice(session, result)
    expect(paid.ok, paid.error).toBe(true)
    expect(paid.state.players[0]!.resources).toMatchObject({ wood: wood + bonus, food: 1 })
  })
})

const partial = (amount: number, spaceId = TREE) =>
  createPartialTakeFromSpaceLeaf({ sourceCard: TAKE, targetSpaceId: spaceId, resource: 'wood', amount })

it.each([
  { spaceId: TREE, amount: 3 },
  { spaceId: TREE, amount: 4 },
  { spaceId: TREE, amount: 5 },
  { spaceId: 'forest', amount: 5 },
])('taking $amount of seven wood without using $spaceId only triggers eligible collect effects', ({ spaceId, amount }) => {
  const session = setup(spaceId, 7, [GUARDIAN, PLOWSMITH], partial(amount, spaceId))
  const result = session.takeAnytimeAction(0, TAKE)
  expect(result.ok, result.error).toBe(true)
  expect(result.state.actionSpaces.find(space => space.id === spaceId)!.resources.wood).toBe(7 - amount)
  expect(result.state.players[0]!.resources).toMatchObject({ wood: amount, food: amount === 5 ? 1 : 2, grain: 1 })
  expect(result.state.players[1]!.resources.food).toBe(amount === 5 ? 3 : 2)
  if (amount < 4) {
    expect(result.interaction.stateId).toBe('idle')
    return
  }
  expect(confirmPlayerSwitch(session).interaction).toMatchObject({ sourceCard: PLOWSMITH, playerIndex: 1 })
})

it('M117 uses the three wood actually collected, excluding the four left on D116', () => {
  const session = setup(TREE, 7, [HORSES], partial(3))
  const result = session.takeAnytimeAction(0, TAKE)
  expect(result.interaction).toMatchObject({ sourceCard: HORSES })
  expect(resolveNonSkipChoice(session, result).state.players[0]!.resources).toMatchObject({ wood: 4, food: 1 })
})

it.each([
  { amount: 3, fuel: 1, bonus: 0 },
  { amount: 4, fuel: 0, bonus: 1 },
  { amount: 4, fuel: 1, bonus: 2 },
  { amount: 5, fuel: 1, bonus: 1 },
])('M118 counts $amount of seven wood taken from D116 without using it (bonus $bonus)', ({ amount, fuel, bonus }) => {
  const session = setup(TREE, 7, [MILL], partial(amount))
  const owner = session.state.players[0]!
  owner.resources.fuel = fuel
  owner.occupationPlayed.push('A116_WoodCutter')
  let result = session.takeAnytimeAction(0, TAKE)
  expect(result.ok, result.error).toBe(true)
  if (amount >= 4 && fuel) {
    const { sourceCard, request } = expectWait(result).interaction
    expect(sourceCard).toBe(MILL)
    assert(request.kind === 'choice')
    const choice = request.options.find(option => option.effectPreview?.kind === 'resourceExchange'
      && option.effectPreview.resourcesGained?.wood === bonus)
    assert(choice)
    result = session.resolveChoice(0, choice.value)
  }
  expect(result.ok, result.error).toBe(true)
  expect(result.interaction.stateId).toBe('idle')
  expect(result.state.players[0]!.resources).toMatchObject({ wood: amount + bonus, fuel: bonus === 2 ? 0 : fuel })
  expect(result.state.players[0]!.stats.resourcesFromBoard).toMatchObject({ wood: amount })
  expect(result.state.actionSpaces.find(space => space.id === TREE)).toMatchObject({ takenBy: [], resources: { wood: 7 - amount } })
  expect(result.state.events.filter(event => event.type === 'resource.moved' && event.reason === 'collect')).toMatchObject([{
    from: { kind: 'actionSpace', spaceId: TREE }, to: { kind: 'player', playerId: owner.id }, resources: { wood: amount },
  }])
  expect(result.state.events.filter(event => event.type === 'actionSpace.useStarted' || event.type === 'worker.placed')).toEqual([])
})

it('M118 ignores wood collected from a non-accumulating space', () => {
  const session = setup('day-laborer', 5, [MILL], partial(5, 'day-laborer'))
  const result = session.takeAnytimeAction(0, TAKE)
  expect(result.ok, result.error).toBe(true)
  expect(result.interaction.stateId).toBe('idle')
  expect(result.state.players[0]!.resources.wood).toBe(5)
})

it.each([{ cards: [GUARDIAN, PLOWSMITH] }, { cards: [HORSES] }, { cards: [MILL] }])('a card gift does not trigger $cards', ({ cards }) => {
  const session = setup(TREE, 7, cards, { type: 'leaf', actionId: 'gain', sourceCard: TAKE, params: { wood: 5 } })
  const result = session.takeAnytimeAction(0, TAKE)
  expect(result.ok, result.error).toBe(true)
  expect(result.interaction.stateId).toBe('idle')
  expect(result.state.players[0]!.resources).toMatchObject({ wood: 5, food: 2 })
  expect(result.state.players[1]!.resources.food).toBe(2)
})

it('five wood collected from Fishing trigger B138 and D169 without making it a wood space for A116', () => {
  const session = setup('fishing', 5, [GUARDIAN, PLOWSMITH])
  session.state.players[0]!.occupationPlayed.push('A116_WoodCutter')
  session.state.actionSpaces.find(space => space.id === 'fishing')!.resources.food = 1
  const result = session.takeAction(0, 'fishing')
  expect(result.ok, result.error).toBe(true)
  expect(result.state.players[0]!.resources).toMatchObject({ wood: 5, food: 2 })
  expect(result.state.players[1]!.resources.food).toBe(3)
  expect(confirmPlayerSwitch(session).interaction).toMatchObject({ sourceCard: PLOWSMITH, playerIndex: 1 })
})

it('three wood granted by M114 at Fishing trigger neither M117 nor A116', () => {
  const session = setup('fishing', 0, [HORSES])
  const player = session.state.players[0]!
  player.occupationPlayed.push('A116_WoodCutter')
  player.minorPlayed.push('M114_RiversideWoods')
  player.farmTerrain = [2, 3, 4].map(col => ({ row: 0, col, kind: 'forest' }))
  session.state.actionSpaces.find(space => space.id === 'fishing')!.resources.food = 1
  const result = session.takeAction(0, 'fishing')
  expect(result.ok, result.error).toBe(true)
  expect(result.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  expect(result.state.players[0]!.resources).toMatchObject({ wood: 3, food: 3 })
})
