import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playOccupation, sessionOptions } from './_helpers/card-regression-session'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { goodsOf, ok } from './_helpers/single-card-session'

const id = 'F125_Stroller'

it('three wood force the three missing types', () => {
  const session = mixedSession(1, (_, p) => { p.occupationHand = [id] })
  let r = playOccupation(session, id)
  for (const item of ['wood', 'wood', 'wood', 'reed', 'stone']) {
    expect(sessionOptions(r).map(o => o.value)).toContain(item)
    r = session.resolveChoice(0, item)
    ok(r)
    if (r.state.players[0]!.cardStates[id]?.stack?.length === 3) {
      expect(sessionOptions(r).map(o => o.value).sort()).toEqual(['clay', 'reed', 'stone'])
      expect(session.resolveChoice(0, 'wood').ok).toBe(false)
    }
  }
  expect(r.state.players[0]!.cardStates[id]?.stack).toEqual(['wood', 'wood', 'wood', 'reed', 'stone', 'clay'])
})

it.each([3, 4, 7])('pops one good from the top at round %i', round => {
  const session = mixedSession(round, (state, p) => {
    p.occupationPlayed = [id]
    p.cardStates[id] = { stack: round === 7 ? ['wood', 'stone'] : ['wood', 'stone', 'clay'] }
    for (const q of state.players) markAllWorkersUsed(state, q)
  })
  const r = autoAdvanceRoundEnd(session)
  expect(goodsOf(r)).toMatchObject({ wood: 0, clay: Number(round === 4), stone: Number(round === 7) })
  expect(r.state.players[0]!.cardStates[id]?.stack).toHaveLength(round === 3 ? 3 : round === 4 ? 2 : 1)
})
