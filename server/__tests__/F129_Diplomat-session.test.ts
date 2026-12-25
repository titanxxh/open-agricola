import { flOptions } from './_helpers/classic-fl'
import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playOccupation } from './_helpers/card-play-lifecycle'
import { goodsOf, ok } from './_helpers/single-card-session'

const id = 'F129_Diplomat'

it.each([7, 8])('records uses on play in round %i', round => {
  const session = mixedSession(round, (_, p) => { p.occupationHand = [id] })
  const r = playOccupation(session, id)
  expect(r.state.players[0]!.cardStates[id]?.counters?.uses).toBe(round === 7 ? 2 : 1)
})

it.each([[14, 1], [14, 0], [13, 1]])('occupied day laborer in round %i with %i uses', (round, uses) => {
  const session = mixedSession(round, (state, p, q) => {
    p.occupationPlayed = [id]
    p.cardStates[id] = { counters: { uses } }
    state.actionSpaces.find(s => s.id === 'day-laborer')!.takenBy = [{ playerId: q.id, workerId: q.workers[0]!.id }]
  })
  const r = session.takeAction(0, 'day-laborer')
  const spent = Number(round === 14 && uses > 0)
  expect(r.ok).toBe(!!spent)
  expect(r.state.players[0]!.cardStates[id]!.counters!.uses).toBe(uses - spent)
  expect(goodsOf(r).food).toBe(10 + spent * 2)
})

it.each([true, false])('occupied farm expansion with free grant %s', free => {
  const session = mixedSession(14, (state, p, q) => {
    p.occupationPlayed = [id]
    p.resources.wood = 2
    p.minorPlayed = free ? ['CWM092_Keys'] : []
    p.cardStates[id] = { counters: { uses: 1 } }
    state.actionSpaces.find(s => s.id === 'farm-expansion')!.takenBy = [{ playerId: q.id, workerId: q.workers[0]!.id }]
  })
  const r = session.takeAction(0, 'farm-expansion')
  ok(r)
  const result = session.commitSelectionChoice(0, { stables: [{ row: 0, col: 2 }] })
  ok(result)
  expect(result.state.players[0]!.cardStates[id]!.counters!.uses).toBe(Number(free))
})

it.each([0, 1])('pays exactly once with two counted grants %i', index => {
  const other = 'CWM016_Diplomat'
  const session = mixedSession(14, (s, p, q) => {
    p.occupationPlayed = [id, other]
    for (const key of p.occupationPlayed) p.cardStates[key] = { counters: { uses: 1 } }
    s.actionSpaces.find(a => a.id === 'day-laborer')!.takenBy = [{ playerId: q.id, workerId: q.workers[0]!.id }]
  })
  const r = session.takeAction(0, 'day-laborer')
  expect(flOptions(r), JSON.stringify(r.interaction).slice(0, 450)).toHaveLength(2)
  const paid = session.resolveChoice(0, flOptions(r)[index]!.value)
  ok(paid)
  const p = paid.state.players[0]!
  expect(p.resources.food).toBe(12)
  expect([id, other].map(k => p.cardStates[k]?.counters?.uses)).toEqual(index === 0 ? [0, 1] : [1, 0])
})

it.each([0, 1])('chooses a free animal or a paid collection %i', index => {
  const session = mixedSession(14, (s, p, q) => {
    p.occupationPlayed = [id, 'CWM013_Cowboy']
    p.cardStates[id] = { counters: { uses: 1 } }
    const market = s.actionSpaces.find(a => a.id === 'sheep-market')!
    market.takenBy = [{ playerId: q.id, workerId: q.workers[0]!.id }]
    market.resources.sheep = 3
  })
  const r = session.takeAction(0, 'sheep-market')
  expect(flOptions(r), JSON.stringify(r.interaction).slice(0, 450)).toHaveLength(2)
  const paid = session.resolveChoice(0, flOptions(r)[index]!.value)
  ok(paid)
  expect(goodsOf(paid).sheep).toBe(index === 0 ? 1 : 3)
  expect(paid.state.players[0]!.cardStates[id]?.counters?.uses).toBe(1 - index)
})

it.each([0, 1])('chooses a round or game use %i', index => {
  const rogue = 'G150_Rogue'
  const session = mixedSession(14, (s, p, q) => {
    p.occupationPlayed = [rogue, id]
    p.cardStates[id] = { counters: { uses: 1 } }
    s.actionSpaces.find(a => a.id === 'day-laborer')!.takenBy = [{ playerId: q.id, workerId: q.workers[0]!.id }]
  })
  const r = session.takeAction(0, 'day-laborer')
  expect(flOptions(r)).toHaveLength(2)
  const paid = session.resolveChoice(0, flOptions(r)[index]!.value)
  ok(paid)
  const p = paid.state.players[0]!
  expect(p.cardStates[id]?.counters?.uses).toBe(index)
  expect(p.cardStates[rogue]?.extraData?.usedRound === 14).toBe(index === 1)
})
