import { afterEach, describe, expect, it } from 'vitest'
import type { PlayerState } from '../../shared/contract/types'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { cardSession, disposeCardSessions, goodsOf, offersCard, ok, skip, waiting } from './_helpers/single-card-session'

const id = 'F017_RockPyramid'
const ROOMS = [{ row: 0, col: 0 }, { row: 0, col: 1 }]
const FIELDS = [{ row: 2, col: 1 }, { row: 2, col: 2 }, { row: 1, col: 2 }, { row: 1, col: 1 }]
afterEach(disposeCardSessions)

const start = (configure: (player: PlayerState) => void) => cardSession({ round: 4 }, player => {
  player.minorPlayed = [id]
  player.houseType = 'stone'
  player.fields = []
  configure(player)
})
const buildRooms = (session: GameSession, rooms = ROOMS) => {
  const r = ok(session.takeAction(0, 'farm-expansion'))
  const construct = waiting(r).request.kind === 'choice'
    ? waiting(r).request.options?.find(option => option.labelKey === 'actions.construct.name')
    : undefined
  if (construct) ok(session.resolveChoice(0, construct.value))
  return ok(session.commitSelectionChoice(0, { rooms }))
}
const plowWhileOffered = (session: GameSession, response: SessionResponse) => {
  let r = response
  let plowed = 0
  while (offersCard(r, id) && waiting(r).request.kind === 'choice') {
    const accept = waiting(r).request.options!.find(option => option.value !== '__skip__')!
    r = ok(session.resolveChoice(0, accept.value))
    expect(waiting(r).request.kind).toBe('farm-select')
    r = ok(session.commitSelectionChoice(0, { tile: FIELDS[plowed]! }))
    plowed += 1
  }
  return { r, plowed }
}

describe('F017 Rock Pyramid', () => {
  it('offers up to two plows for each stone room paid with stone', () => {
    const session = start(player => Object.assign(player.resources, { stone: 10, reed: 4 }))
    const built = buildRooms(session)
    expect(built.state.players[0]!.rooms).toBe(4)
    const { r, plowed } = plowWhileOffered(session, built)
    expect(plowed).toBe(4)
    expect(r.state.players[0]!.fields).toHaveLength(4)
    expect(waiting(r).request.kind).toBe('confirm-next-player')
  })

  it('splits one paid stone over two rooms as one plus nothing', () => {
    const session = start(player => {
      player.minorPlayed = [id, 'A014_CarpentersHammer']
      player.occupationPlayed = ['E150_RockBeater', 'H122_BrickBuilder']
      Object.assign(player.resources, { stone: 1, clay: 1, reed: 2 })
    })
    const built = buildRooms(session)
    expect(built.state.players[0]!.rooms).toBe(4)
    expect(goodsOf(built)).toMatchObject({ stone: 0, clay: 0, reed: 0 })
    const { r, plowed } = plowWhileOffered(session, built)
    expect(plowed).toBe(3)
    expect(r.state.players[0]!.fields).toHaveLength(3)
  })

  it('stops offering plows once the player declines', () => {
    const session = start(player => Object.assign(player.resources, { stone: 5, reed: 2 }))
    const built = buildRooms(session, [ROOMS[0]!])
    ok(session.resolveChoice(0, waiting(built).request.options!.find(option => option.value !== '__skip__')!.value))
    let r = ok(session.commitSelectionChoice(0, { tile: FIELDS[0]! }))
    expect(offersCard(r, id)).toBe(true)
    r = skip(session, r)
    expect(offersCard(r, id)).toBe(false)
    expect(r.state.players[0]!.fields).toHaveLength(1)
  })

  it('does not trigger for clay rooms', () => {
    const session = start(player => {
      player.houseType = 'clay'
      Object.assign(player.resources, { clay: 10, reed: 4 })
    })
    const built = buildRooms(session)
    expect(built.state.players[0]!.rooms).toBe(4)
    expect(offersCard(built, id)).toBe(false)
    expect(built.state.players[0]!.fields).toHaveLength(0)
  })
})
