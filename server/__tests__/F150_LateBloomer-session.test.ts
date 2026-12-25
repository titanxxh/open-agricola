import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { offers, offersCard, ok, settle } from './_helpers/single-card-session'
import { familySize, newbornCount, setActiveWorkerCount, setWorkersAtHome, workersAvailable } from '../../shared/domain/player'

const id = 'F150_LateBloomer'
const start = (own: number, others: number, rooms: number, home = 1) => mixedSession(8, (s, p) => {
  p.occupationPlayed = [id]
  s.players.forEach((player, seat) => {
    const family = seat ? others : own
    setActiveWorkerCount(player, family)
    setWorkersAtHome(s, player, seat ? 1 : home)
  })
  p.rooms = rooms
  p.roomTiles = [[1, 0], [2, 0], [0, 0], [0, 1]].slice(0, rooms).map(([row, col]) => ({ row: row!, col: col! }))
}, 4)
const offered = (session: ReturnType<typeof start>) =>
  session.getState().interaction.anytimeActions.some(action => action.id === id)
const turn = (session: ReturnType<typeof start>, seat: number, space: string) => {
  const r = settle(session, ok(session.takeAction(seat, space)))
  return r.interaction.stateId === 'wait' && r.interaction.request.kind === 'confirm-next-player'
    ? settle(session, ok(session.resolveChoice(seat, 'confirm'))) : r
}

it('adds an adult who can still be placed this round', () => {
  const session = start(2, 3, 3)
  const r = ok(session.takeAnytimeAction(0, id))
  const p = r.state.players[0]!
  expect([familySize(p), newbornCount(p), workersAvailable(r.state, p)]).toEqual([3, 0, 2])
  expect(offered(session)).toBe(false)
})

it.each([[2, 2, 3], [3, 2, 4], [2, 3, 2]])('is not offered with %i people against %i and %i rooms', (own, others, rooms) => {
  expect(offered(start(own, others, rooms))).toBe(false)
})

it('can be repeated while the player still has the fewest people and a room', () => {
  const session = start(2, 4, 4)
  ok(session.takeAnytimeAction(0, id))
  expect(offered(session)).toBe(true)
  expect(familySize(ok(session.takeAnytimeAction(0, id)).state.players[0]!)).toBe(4)
  expect(offered(session)).toBe(false)
})

it.each([true, false])('is offered as a turn once no person is at home (accepted %s)', accepted => {
  const session = start(2, 3, 3)
  turn(session, 0, 'day-laborer')
  let r = session.getState()
  for (const [seat, space] of [[1, 'forest'], [2, 'clay-pit'], [3, 'reed-bank']] as const) r = turn(session, seat, space)
  expect(offersCard(r, id)).toBe(true)
  r = settle(session, ok(session.resolveChoice(0, offers(r)[accepted ? 0 : 1]!.value)))
  if (!accepted) {
    expect(familySize(r.state.players[0]!)).toBe(2)
    return
  }
  r = settle(session, ok(session.resolveChoice(0, offers(r).find(offer => offer.value.includes('fishing'))!.value)))
  const p = r.state.players[0]!
  expect(familySize(p)).toBe(3)
  expect(r.state.actionSpaces.find(a => a.id === 'fishing')!.takenBy).toMatchObject([{ playerId: p.id }])
})

it('is not also offered at any time while its own turn is offered', () => {
  const session = start(2, 3, 4)
  turn(session, 0, 'day-laborer')
  let r = session.getState()
  for (const [seat, space] of [[1, 'forest'], [2, 'clay-pit'], [3, 'reed-bank']] as const) r = turn(session, seat, space)
  expect(offersCard(r, id)).toBe(true)
  expect(offered(session)).toBe(false)
  expect(session.takeAnytimeAction(0, id).ok).toBe(false)
  r = settle(session, ok(session.resolveChoice(0, offers(r)[0]!.value)))
  expect(offered(session)).toBe(false)
  r = settle(session, ok(session.resolveChoice(0, offers(r).find(offer => offer.value.includes('fishing'))!.value)))
  expect(familySize(r.state.players[0]!)).toBe(3)
})
