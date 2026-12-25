import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { markAllWorkersUsed, setActiveWorkerCount } from '../../shared/domain/player'
import { resolveNonSkipChoice } from './_helpers/trigger-select'
import { goodsOf, ok } from './_helpers/single-card-session'
import { playMinor } from './_helpers/card-regression-session'

const id = 'G049_ClayTablet'

it.each(['wood', 'clay', 'stone'] as const)('requires a clay house when buying in a %s house', houseType => {
  const session = mixedSession(8, (_state, p) => {
    p.houseType = houseType
    p.minorHand = [id]
    p.resources.clay = 1
  })
  const r = ok(playMinor(session, id))
  const player = r.state.players[0]!
  expect(player.minorPlayed.includes(id)).toBe(houseType === 'clay')
  expect(player.minorHand.includes(id)).toBe(houseType !== 'clay')
  expect(goodsOf(r).clay).toBe(houseType === 'clay' ? 0 : 1)
})

it.each(['free', 'no target', 'one clay', 'individual cost'])('before reveal with %s', mode => {
  const card = mode === 'free' ? 'F114_GardeningEnthusiast' : 'C127_Lover'
  const clay = mode === 'one clay' ? 1 : 2
  const session = mixedSession(11, (state, p) => {
    p.minorPlayed = [id]
    p.resources.clay = clay
    p.resources.food = 0
    p.occupationHand = [card]
    if (mode === 'no target') setActiveWorkerCount(p, 5)
    for (const q of state.players) {
      q.resources.food = 2 * q.workers.filter(w => w.isActive).length
      markAllWorkersUsed(state, q)
    }
  })
  const r = autoAdvanceRoundEnd(session, { onChoice: i => {
    expect(i.playerIndex).toBe(0)
    expect(session.state.round).toBe(11)
    return resolveNonSkipChoice(session, session.getState())
  } })
  const played = mode === 'free' || mode === 'individual cost'
  expect(r.state.round).toBe(12)
  expect(goodsOf(r).clay).toBe(clay - Number(played) * 2)
  expect(r.state.players[0]!.occupationPlayed.includes(card)).toBe(played)
  expect(goodsOf(r).begging).toBe(mode === 'individual cost' ? 3 : 0)
})
