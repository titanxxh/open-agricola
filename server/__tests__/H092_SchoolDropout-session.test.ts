import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { offers, offersCard, ok, settle } from './_helpers/single-card-session'
import { newbornCount, setActiveWorkerCount, setWorkersAtHome, workersAvailable } from '../../shared/domain/player'

const id = 'H092_SchoolDropout'
const start = (home: number, newborns: number, owned = true) => mixedSession(8, (s, p, o) => {
  if (owned) p.occupationPlayed = [id]
  setActiveWorkerCount(p, home + newborns + 1)
  setWorkersAtHome(s, p, home)
  setWorkersAtHome(s, o, 2)
  s.actionSpaces.forEach(space => { space.takenBy = space.takenBy.filter(ref => ref.playerId !== p.id) })
  const active = p.workers.filter(w => w.isActive)
  const away = active.slice(home)
  away.forEach((worker, i) => {
    worker.isNewborn = i < newborns
    s.actionSpaces.find(a => a.id === ['forest', 'clay-pit', 'reed-bank'][i])!.takenBy = [{ playerId: p.id, workerId: worker.id }]
  })
})
const early = (session: ReturnType<typeof start>) => session.state.roundActionOrder.slice(0, 6) as string[]
const turn = (session: ReturnType<typeof start>, seat: number, space: string) => {
  const r = settle(session, ok(session.takeAction(seat, space)))
  return r.interaction.stateId === 'wait' && r.interaction.request.kind === 'confirm-next-player'
    ? settle(session, ok(session.resolveChoice(seat, 'confirm'))) : r
}

it('makes the offspring an adult and closes the first six round spaces for that player only', () => {
  const session = start(1, 1)
  const open = session.getActionAvailability(0)
  const before = early(session).filter(space => open[space])
  expect(before.length).toBeGreaterThan(0)
  const r = ok(session.takeAnytimeAction(0, id))
  const p = r.state.players[0]!
  expect([newbornCount(p), workersAvailable(r.state, p)]).toEqual([0, 2])
  const after = session.getActionAvailability(0)
  expect(early(session).filter(space => after[space])).toEqual([])
  expect(after['day-laborer']).toBe(true)
  const late = r.state.roundActionOrder.slice(6, 8) as string[]
  expect(late.map(space => after[space])).toEqual(late.map(space => open[space]))
  const next = turn(session, 0, 'day-laborer')
  expect(next.state.currentPlayerIndex).toBe(1)
  expect(before.some(space => session.getActionAvailability(1)[space])).toBe(true)
})

it('gives a turn for the offspring after the last adult', () => {
  const session = start(1, 1)
  turn(session, 0, 'day-laborer')
  let r = turn(session, 1, 'fishing')
  expect(offersCard(r, id)).toBe(true)
  r = ok(session.resolveChoice(0, offers(r)[0]!.value))
  r = settle(session, r)
  expect(r.state.players[0]!.cardStates[id]?.extraData?.bannedRound).toBe(8)
  const values = offers(r).map(offer => offer.value)
  expect(values.some(value => early(session).some(space => value.includes(space)))).toBe(false)
  r = settle(session, ok(session.resolveChoice(0, values.find(value => value.includes('traveling-players') || value.includes('farmland'))!)))
  expect(r.state.actionSpaces.flatMap(a => a.takenBy).filter(ref => ref.playerId === r.state.players[0]!.id)).toHaveLength(3)
})

it('leaves the round spaces open when the offspring stays a newborn', () => {
  const session = start(1, 1)
  turn(session, 0, 'day-laborer')
  let r = turn(session, 1, 'fishing')
  r = settle(session, ok(session.resolveChoice(0, offers(r)[1]!.value)))
  expect(newbornCount(r.state.players[0]!)).toBe(1)
  expect(r.state.players[0]!.cardStates[id]?.extraData?.bannedRound).toBeUndefined()
})

it.each([[0, true], [1, false]])('offers nothing with %i newborns (owned %s)', (newborns, owned) => {
  const session = start(1, newborns, owned)
  expect(session.getState().interaction.anytimeActions.some(action => action.id === id)).toBe(false)
})
