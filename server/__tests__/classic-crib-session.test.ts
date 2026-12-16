import { describe, expect, it, onTestFinished } from 'vitest'
import { familySize, markAllWorkersUsed } from '../../shared/domain/player'
import { sessionOptions } from './_helpers/card-regression-session'
import { setupMoorAudit } from './_helpers/moor-rules-audit'
import { resolveNonSkipChoice, resolveSkipChoice, resolveTriggerIfPresent } from './_helpers/trigger-select'

const GARDEN = 'CFL020_LoveGarden'
const CRIB = 'CWM072_Crib'
const HOUSE = 'M089_BirthingHouse'

const endWork = (cards: string[], seats = 2) => {
  const session = setupMoorAudit(seats, 8)
  onTestFinished(() => session.dispose())
  const state = session.state
  const owner = state.players[0]!
  const other = state.players[1]!
  owner.occupationPlayed = ['E113_Godmother']
  owner.minorPlayed = [HOUSE, ...cards]
  owner.rooms = 3
  owner.roomTiles.push({ row: 0, col: 0 })
  if (cards.includes(GARDEN)) {
    for (const [index, space] of ['wish-children', 'farm-expansion'].entries()) {
      state.actionSpaces.find(s => s.id === space)!.takenBy = [{ playerId: other.id, workerId: other.workers[index]!.id }]
    }
  }
  session.loadState(state)
  if (!cards.includes(GARDEN)) {
    const birth = session.takeAction(0, 'wish-children')
    expect(birth.ok, birth.error).toBe(true)
    expect(familySize(birth.state.players[0]!)).toBe(3)
    session.loadState(birth.state)
  }
  for (const player of session.state.players) markAllWorkersUsed(session.state, player)
  return { session, response: session.performRoundEnd() }
}

describe('Crib at the end of the work phase', () => {
  it.each([
    { cards: [CRIB, GARDEN], seats: 2, score: false },
    { cards: [GARDEN, CRIB], seats: 2, score: true },
    { cards: [CRIB, GARDEN], seats: 3, score: false },
  ])('offers one Crib choice after the Love Garden birth with $cards in $seats seats', ({ cards, seats, score }) => {
    const { session, response } = endWork(cards, seats)
    expect(sessionOptions(response).map(o => o.value)).toEqual([GARDEN, '__pass__'])
    const birth = resolveNonSkipChoice(session, response)
    expect(familySize(birth.state.players[0]!)).toBe(3)
    expect(birth.state.players[0]!.resources).toMatchObject({ food: 21, fuel: 21, vegetable: 1 })
    expect(sessionOptions(birth).map(o => o.value)).toContain(CRIB)
    const choose = resolveTriggerIfPresent(session, birth, CRIB)
    const options = sessionOptions(choose)
    expect(options).toHaveLength(2)
    const done = session.resolveChoice(0, options[score ? 1 : 0]!.value)
    expect(done.ok, done.error).toBe(true)
    expect(done.state.round).toBe(9)
    expect(done.state.players[0]!.resources.food).toBe(score ? 19 : 23)
    expect(done.state.players[0]!.cardStates[CRIB]?.counters?.bonusVp ?? 0).toBe(score ? 1 : 0)
  })

  it('does not award the Crib when the birth is declined', () => {
    const { session, response } = endWork([GARDEN, CRIB])
    const done = resolveSkipChoice(session, response)
    expect(done.state.round).toBe(9)
    expect(done.state.players[0]!.resources.food).toBe(20)
    expect(familySize(done.state.players[0]!)).toBe(2)
  })

  it('still sees an earlier birth on the ordinary space and lets the owner decline', () => {
    const { session, response } = endWork([CRIB])
    expect(response.interaction).toMatchObject({ sourceCard: CRIB })
    const done = resolveSkipChoice(session, response)
    expect(done.state.round).toBe(9)
    expect(done.state.players[0]!.resources.food).toBe(21)
  })
})
