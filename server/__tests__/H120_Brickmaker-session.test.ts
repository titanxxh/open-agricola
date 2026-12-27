import { afterEach, describe, expect, it } from 'vitest'
import type { PlayerState } from '../../shared/contract/types'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { revealRoundSpaces } from './_helpers/session-fixtures'
import { cardSession, disposeCardSessions, goodsOf, ok, waiting } from './_helpers/single-card-session'

const id = 'H120_Brickmaker'
afterEach(disposeCardSessions)

const start = (configure: (player: PlayerState, opponent: PlayerState) => void) => cardSession({ round: 6 }, (player, state) => {
  player.occupationPlayed = [id]
  revealRoundSpaces(state, 'house-redevelopment', 'major-improvement')
  configure(player, state.players[1]!)
})
const chooseMajor = (session: GameSession, response: SessionResponse, majorId: string, seat = 0) => {
  let r = response
  for (let step = 0; step < 3 && !r.state.players[seat]!.improvements.includes(majorId); step += 1) {
    const options = waiting(r).request.options ?? []
    const next = options.find(option => option.value === majorId) ?? options.find(option => option.value.startsWith('action-improvement-'))
    expect(next, JSON.stringify(options)).toBeDefined()
    r = ok(session.resolveChoice(seat, next!.value))
  }
  return r
}
const buildRooms = (session: GameSession, rooms: { row: number; col: number }[]) => {
  const r = ok(session.takeAction(0, 'farm-expansion'))
  const construct = waiting(r).request.kind === 'choice'
    ? waiting(r).request.options?.find(option => option.labelKey === 'actions.construct.name')
    : undefined
  if (construct) ok(session.resolveChoice(0, construct.value))
  return ok(session.commitSelectionChoice(0, { rooms }))
}
const endOfTurn = (r: SessionResponse) => {
  expect(waiting(r).request.kind).toBe('confirm-next-player')
  return goodsOf(r).clay
}

describe('H120 Brickmaker', () => {
  it('returns one clay at the end of a turn in which an improvement cost three clay', () => {
    const session = start(player => Object.assign(player.resources, { clay: 3, stone: 1 }))
    const r = chooseMajor(session, ok(session.takeAction(0, 'major-improvement')), 'Major_ClayOven')
    expect(r.state.players[0]!.improvements).toContain('Major_ClayOven')
    expect(endOfTurn(r)).toBe(1)
  })

  it('judges rooms built at once as one item on the total clay paid', () => {
    const session = start(player => {
      player.houseType = 'clay'
      Object.assign(player.resources, { clay: 10, reed: 4 })
    })
    const r = buildRooms(session, [{ row: 0, col: 0 }, { row: 0, col: 1 }])
    expect(r.state.players[0]!.rooms).toBe(4)
    expect(endOfTurn(r)).toBe(3)
  })

  it('counts a renovation and an improvement in the same turn separately', () => {
    const session = start(player => Object.assign(player.resources, { clay: 6, reed: 1 }))
    const renovated = ok(session.takeAction(0, 'house-redevelopment'))
    expect(renovated.state.players[0]!.houseType).toBe('clay')
    expect(goodsOf(renovated).clay).toBe(4)
    const r = chooseMajor(session, renovated, 'Major_CookingHearth1')
    expect(r.state.players[0]!.improvements).toContain('Major_CookingHearth1')
    expect(endOfTurn(r)).toBe(3)
  })

  it('gives nothing for an improvement paid without clay or for another player paying clay', () => {
    const own = start(player => Object.assign(player.resources, { wood: 2, stone: 2 }))
    const joinery = chooseMajor(own, ok(own.takeAction(0, 'major-improvement')), 'Major_Joinery')
    expect(joinery.state.players[0]!.improvements).toContain('Major_Joinery')
    expect(endOfTurn(joinery)).toBe(0)

    const other = start((_, opponent) => Object.assign(opponent.resources, { clay: 4 }))
    ok(other.takeAction(0, 'day-laborer'))
    ok(other.resolveChoice(0, 'confirm'))
    const hearth = chooseMajor(other, ok(other.takeAction(1, 'major-improvement')), 'Major_CookingHearth1', 1)
    expect(hearth.state.players[1]!.improvements).toContain('Major_CookingHearth1')
    expect(goodsOf(hearth, 1).clay).toBe(0)
    expect(goodsOf(hearth, 0).clay).toBe(0)
  })
})
