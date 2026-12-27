import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { loadTestCardImpls } from './_helpers/session-fixtures'
import { goodsOf, ok } from './_helpers/single-card-session'
import { commit, finishRound, option, turn, wholeRound } from './_helpers/whole-round'

const id = 'F014_Gimlet'

it.each(['wood', 'clay', 'stone'] as const)('discounts both %s rooms', material => {
  const session = mixedSession(6, (_, p) => {
    p.minorPlayed = [id]
    p.houseType = material
    p.resources[material] = 8
    p.resources.reed = 4
  })
  let r = ok(session.takeAction(0, 'farm-expansion'))
  const build = r.interaction.request.options?.find(o => o.labelKey === 'actions.construct.name')
  if (build) ok(session.resolveChoice(0, build.value))
  r = ok(session.commitSelectionChoice(0, { rooms: [{ row: 1, col: 1 }, { row: 2, col: 1 }] }))
  expect(r.state.players[0]!.rooms).toBe(4)
  expect(goodsOf(r)[material]).toBe(0)
})

it.each([1, 2, 3])('discounts up to two in the first batch of %i and none in the second', count => {
  const session = mixedSession(6, (_, p) => {
    p.minorPlayed = [id, 'extra']
    p.resources.wood = 8
  })
  loadTestCardImpls(session, { extra: { listeners: [{
    id: 'extra', cardIds: ['extra'], actions: ['stables'], phases: ['after'],
    handler: ctx => ctx.sourceCard === 'extra' ? undefined : {
      sourceCard: 'extra', flow: { type: 'leaf', actionId: 'stables', sourceCard: 'extra' },
    },
  }] } })
  ok(session.takeAction(0, 'farm-expansion'))
  const first = ok(session.commitSelectionChoice(0, { stables: Array.from({ length: count }, (_, col) => ({ row: 0, col })) }))
  const left = 8 - 2 * count + Math.min(count, 2)
  expect(goodsOf(first).wood).toBe(left)
  const second = ok(session.commitSelectionChoice(0, { stables: [{ row: 1, col: 1 }] }))
  expect(goodsOf(second).wood).toBe(left - 2)
})

it.each([
  { builtBefore: true, paid: 2 },
  { builtBefore: false, paid: 1 },
])('pays $paid wood for a stable after playing Gimlet, stable built earlier in the round: $builtBefore', ({ builtBefore, paid }) => {
  const session = wholeRound({ round: 5 }, (player, state) => {
    for (const seat of state.players) Object.assign(seat, { pastures: [], resources: { ...seat.resources, food: 20 } })
    Object.assign(player, { minorHand: [id], occupationPlayed: ['C094_StableCleaner'] })
    Object.assign(player.resources, { wood: 9, clay: 1 })
  })
  const buildStable = (row: number) => {
    const { wood } = goodsOf(session.getState())
    turn(session, 0, 'farm-expansion', commit({ stables: [{ row, col: 2 }] }))
    return wood - goodsOf(session.getState()).wood
  }
  if (builtBefore) {
    ok(session.takeAnytimeAction(0, 'C94-stable-cleaner-anytime'))
    ok(session.commitSelectionChoice(0, { stables: [{ row: 0, col: 3 }] }))
  }
  turn(session, 0, 'meeting-place', option('actions.improvement.name'))
  expect(session.state.players[0]!.minorPlayed).toEqual([id])
  turn(session, 1, 'day-laborer')
  expect(buildStable(0)).toBe(paid)
  finishRound(session)
  expect(session.state.currentPlayerIndex).toBe(0)
  expect(buildStable(1)).toBe(1)
})
