import { expect, it } from 'vitest'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { mixedSession } from './_helpers/classic-mixed-session'
import { flOptions } from './_helpers/classic-fl'
import { goodsOf, occupy, offers, ok } from './_helpers/single-card-session'
import type { SessionResponse } from '../game/authoritative-session'

const id = 'H025_Dismissal'
const start = (configure: (state: GameState, player: PlayerState) => void, players = 3, round = 6) => mixedSession(round, (s, p) => {
  p.minorPlayed = [id]
  configure(s, p)
}, players)
const holders = (r: SessionResponse) => r.state.players.map(player => [player.minorPlayed.includes(id), player.minorHand.includes(id)])

it('uses a space occupied by another player and hands the card to that player', () => {
  const session = start(s => occupy(s, 2, 'day-laborer'))
  const r = ok(session.takeAction(0, 'day-laborer'))
  expect(goodsOf(r).food).toBe(12)
  expect(holders(r)).toEqual([[false, false], [false, false], [false, true]])
})

it('lets the player choose between two occupants', () => {
  const session = start(s => { for (const seat of [1, 2]) occupy(s, seat, 'day-laborer') })
  const r = ok(session.takeAction(0, 'day-laborer'))
  expect(offers(r).map(offer => offer.value)).toEqual([1, 2].map(seat => r.state.players[seat]!.id))
  const done = ok(session.resolveChoice(0, r.state.players[1]!.id))
  expect(goodsOf(done).food).toBe(12)
  expect(holders(done)).toEqual([[false, false], [false, true], [false, false]])
})

it('keeps the card when the space is free', () => {
  const r = ok(start(() => {}).takeAction(0, 'day-laborer'))
  expect(holders(r)[0]).toEqual([true, false])
})

it.each(['own person', 'no card'])('does not open an occupied space: %s', mode => {
  const session = start((s, p) => {
    if (mode === 'no card') p.minorPlayed = []
    occupy(s, mode === 'own person' ? 0 : 1, 'day-laborer')
  })
  const before = holders(session.getState())
  expect(session.takeAction(0, 'day-laborer').ok).toBe(false)
  expect(holders(session.getState())).toEqual(before)
})

it('is not handed over when another card already allows the space', () => {
  const session = start((s, p) => {
    p.minorPlayed = [id, 'G028_Dictionary']
    p.occupationHand = ['A116_WoodCutter']
    occupy(s, 1, 'lessons')
  })
  expect(holders(ok(session.takeAction(0, 'lessons')))[0]).toEqual([true, false])
})

it.each([['F129_Diplomat', 0], ['F129_Diplomat', 1], ['CWM016_Diplomat', 0], ['CWM016_Diplomat', 1]])(
  'together with %s it pays exactly one of the two, option %i', (other, index) => {
    const session = start((s, p) => {
      p.occupationPlayed = [other]
      p.cardStates[other] = { counters: { uses: 1 } }
      occupy(s, 1, 'day-laborer')
    }, 3, 14)
    let r = ok(session.takeAction(0, 'day-laborer'))
    expect(flOptions(r)).toHaveLength(2)
    r = ok(session.resolveChoice(0, flOptions(r)[index]!.value))
    const spent = r.state.players[0]!.cardStates[other]!.counters!.uses === 0
    expect(Number(!holders(r)[0]![0]) + Number(spent)).toBe(1)
    expect(goodsOf(r).food).toBe(12)
  })

it('never opens an occupied Meeting Place', () => {
  const session = start(s => occupy(s, 1, 'meeting-place'))
  const r = session.takeAction(0, 'meeting-place')
  expect(r.ok).toBe(false)
  expect(holders(r)[0]).toEqual([true, false])
})
