import { expect, it, onTestFinished } from 'vitest'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { createWorkSession } from './_helpers/session-fixtures'
import { resolveNonSkipChoice, resolveSkipChoice } from './_helpers/trigger-select'

it.each([
  { clay: 3, grain: 1, vegetable: 0, fuel: 0 },
  { clay: 4, grain: 2, vegetable: 0, fuel: 1 },
  { clay: 6, grain: 1, vegetable: 1, fuel: 1 },
  { clay: 9, grain: 1, vegetable: 1, fuel: 1 },
])('A175, M110 and M127 count $clay clay taken by A173 without a placement', (expected) => {
  const session = createWorkSession({
    options: { playerCount: 5, enableFarmersOfTheMoor: true, allowIncompleteFarmersOfTheMoorMinorDeal: true },
    configure(state) {
      state.round = 2
      const owner = state.players[0]!
      owner.occupationPlayed = ['A173_ClayThief', 'A175_HollowGardener']
      owner.minorPlayed = ['M110_FarmCart', 'M127_Wheelbarrow']
      Object.assign(owner.resources, { clay: 0, grain: 0, vegetable: 0, fuel: 0 })
      state.actionSpaces.find(space => space.id === 'hollow-56')!.resources.clay = expected.clay - 3
      for (const player of state.players) markAllWorkersUsed(state, player)
    },
  })
  onTestFinished(() => session.dispose())
  const offer = session.performRoundEnd()
  expect(offer.interaction).toMatchObject({ sourceCard: 'A173_ClayThief' })
  const result = resolveNonSkipChoice(session, offer)
  expect(result.ok, result.error).toBe(true)
  expect(result.state.actionSpaces.find(space => space.id === 'hollow-56')).toMatchObject({
    resources: { clay: 0 }, takenBy: [],
  })
  expect(result.state.players[0]!.resources).toMatchObject(expected)
})

it.each([true, false])('B180 counts only the food actually taken with Fish Hook (take = %s)', (take) => {
  const session = createWorkSession({
    configure(state) {
      const owner = state.players[0]!
      owner.occupationPlayed = ['B180_GameTeaser']
      owner.minorPlayed = ['CWM080_FishHook']
      owner.resources.food = 0
      state.actionSpaces.find(space => space.id === 'fishing')!.resources.food = 4
    },
  })
  onTestFinished(() => session.dispose())
  const offer = session.takeAction(0, 'reed-bank')
  expect(offer.interaction).toMatchObject({ sourceCard: 'CWM080_FishHook' })
  const result = take ? resolveNonSkipChoice(session, offer) : resolveSkipChoice(session, offer)
  expect(result.ok, result.error).toBe(true)
  expect(result.state.actionSpaces.find(space => space.id === 'fishing')!.resources.food).toBe(take ? 3 : 4)
  expect(result.state.players[0]!.resources).toMatchObject({
    food: take ? 1 : 0, cattle: take ? 1 : 0, boar: 0, sheep: 0,
  })
})

it.each([
  { owner: 0, teaser: 0, food: 1, cattle: 1, boar: 0, sheep: 0 },
  { owner: 0, teaser: 0, food: 2, cattle: 0, boar: 1, sheep: 0 },
  { owner: 0, teaser: 0, food: 3, cattle: 0, boar: 0, sheep: 1 },
  { owner: 0, teaser: 0, food: 4, cattle: 0, boar: 0, sheep: 0 },
  { owner: 1, teaser: 1, food: 1, cattle: 1, boar: 0, sheep: 0 },
  { owner: 1, teaser: 0, food: 1, cattle: 0, boar: 0, sheep: 0 },
])('Top-Outer at seat $owner takes $food food with B180 at seat $teaser', ({ owner, teaser, ...expected }) => {
  const session = createWorkSession({
    options: { playerCount: 5 },
    configure(state) {
      state.players[owner]!.occupationPlayed = ['C173_TopOuter']
      state.players[teaser]!.occupationPlayed.push('B180_GameTeaser')
      state.players[owner]!.resources.food = 0
      Object.assign(state.players[0]!.resources, { wood: 5, reed: 2, food: 0 })
      state.actionSpaces.find(space => space.id === 'traveling-players-56')!.resources.food = expected.food
    },
  })
  onTestFinished(() => session.dispose())
  const result = session.takeAction(0, 'house-building-56')
  expect(result.ok, result.error).toBe(true)
  expect(result.state.actionSpaces.find(space => space.id === 'traveling-players-56')!.resources.food).toBe(0)
  expect(result.state.players[owner]!.resources).toMatchObject(expected)
  if (owner !== 0) expect(result.state.players[0]!.resources).toMatchObject({ food: 0, cattle: 0, boar: 0, sheep: 0 })
})
