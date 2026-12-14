import { expect, it, onTestFinished } from 'vitest'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { createWorkSession } from './_helpers/session-fixtures'
import { resolveNonSkipChoice, resolveSkipChoice } from './_helpers/trigger-select'

const QUARTERS = 'M093_FarmhandsQuarters'
const SUPPLIES = 'M024_BasicSupplies'
const OAK = 'M115_OakBark'
const PILE = 'B004_WoodPile'
const DEPOSIT = 'M102_SavingsDeposit'
const moor = { enableFarmersOfTheMoor: true, allowIncompleteFarmersOfTheMoorMinorDeal: true }

it.each([
  { second: OAK, skip: false, passed: [SUPPLIES] },
  { second: OAK, skip: true, passed: [SUPPLIES] },
  { second: PILE, skip: false, passed: [SUPPLIES, PILE] },
])('M093 counts each pass once across Overachiever and Wish for Children ($second, skip = $skip)', ({ second, skip, passed }) => {
  const session = createWorkSession({
    options: { ...moor, playerCount: 3 },
    configure(state) {
      state.round = 14
      const actor = state.players[0]!
      actor.minorHand = [SUPPLIES, second]
      actor.occupationPlayed = ['E130_Overachiever']
      actor.rooms = 3
      actor.roomTiles.push({ row: 0, col: 0 })
      actor.farmTerrain = []
      actor.resources.vegetable = 1
      actor.improvements = ['Major_Fireplace1', 'Major_Well']
      state.players[1]!.minorPlayed = [QUARTERS]
      state.players[1]!.resources.food = 3
    },
  })
  onTestFinished(() => session.dispose())
  const extra = resolveNonSkipChoice(session, session.takeAction(0, 'wish-children'))
  expect(extra.ok, extra.error).toBe(true)
  const normal = session.resolveChoice(0, SUPPLIES)
  expect(normal.state.players[1]!.resources.food).toBe(4)
  const result = skip ? resolveSkipChoice(session, normal) : resolveNonSkipChoice(session, normal)
  expect(result.ok, result.error).toBe(true)
  expect(result.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  expect(result.state.players[0]!.minorHand).toEqual(skip ? [second] : [])
  expect(result.state.events.filter(event => event.type === 'card.passed').map(event => event.cardId)).toEqual(passed)
  expect(result.state.players[1]!.minorHand).toEqual(expect.arrayContaining(passed))
  expect(result.state.players[1]!.resources.food).toBe(3 + passed.length)
})

it('M093 also rewards an independent Savings Deposit pass at harvest', () => {
  const session = createWorkSession({
    options: moor,
    configure(state) {
      state.round = 4
      state.players[0]!.minorPlayed = [DEPOSIT]
      state.players[1]!.minorPlayed = [QUARTERS]
      for (const player of state.players) {
        Object.assign(player.resources, { food: 20, fuel: 20 })
        markAllWorkersUsed(state, player)
      }
    },
  })
  onTestFinished(() => session.dispose())
  const result = session.performRoundEnd()
  expect(result.ok, result.error).toBe(true)
  expect(result.state.players[1]!.minorHand).toContain(DEPOSIT)
  expect(result.state.events.filter(event => event.type === 'resource.moved' && event.sourceCardId === QUARTERS))
    .toMatchObject([{ resources: { food: 1 }, to: { playerId: result.state.players[1]!.id } }])
})
