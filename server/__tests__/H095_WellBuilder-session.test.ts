import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { resolveNonSkipChoice } from './_helpers/trigger-select'
import { playImprovement, playOccupation } from './_helpers/card-play-lifecycle'
import { playMinor } from './_helpers/card-regression-session'
import { goodsOf } from './_helpers/single-card-session'

const id = 'H095_WellBuilder'

it.each(['Major_Well', 'Major_Well2'])('fixed price of %s under both action types', card => {
  for (const space of ['meeting-place', 'major-improvement']) {
    const session = mixedSession(6, (state, p) => {
      state.availableMajorImprovements = [card]
      p.occupationPlayed = [id]
      Object.assign(p.resources, { wood: 1, stone: 1 })
    })
    const p = playImprovement(session, card, space).state.players[0]!
    expect(p.improvements).toContain(card)
    expect(p.resources).toMatchObject({ wood: 0, stone: 0 })
  }
})

it.each([false, true])('one wood only with stonecutter %s', discount => {
  const session = mixedSession(5, (state, p) => {
    state.availableMajorImprovements = ['Major_Well']
    p.resources.wood = 1
    p.occupationPlayed = discount ? [id, 'A143_Stonecutter'] : [id]
  })
  const r = discount ? playImprovement(session, 'Major_Well', 'meeting-place') : playMinor(session, 'Major_Well')
  expect(r.state.players[0]!.improvements.includes('Major_Well')).toBe(discount)
  expect(goodsOf(r).wood).toBe(Number(!discount))
})

it.each(['Major_Well', 'Major_Well2'])('does not reprice a free %s from Speculator', card => {
  const speculator = 'G131_Speculator'
  const early = mixedSession(4, (_, p) => { p.occupationHand = [speculator] })
  const played = playOccupation(early, speculator).state.players[0]!
  const session = mixedSession(8, (s, p) => {
    p.occupationPlayed = [id, speculator]
    p.cardStates[speculator] = played.cardStates[speculator]!
    s.availableMajorImprovements = [card]
    for (const q of s.players) markAllWorkersUsed(s, q)
  })
  const r = autoAdvanceRoundEnd(session, { onChoice: () => resolveNonSkipChoice(session, session.getState()) })
  expect(r.state.round).toBe(9)
  expect(r.state.players[0]!.improvements).toContain(card)
  expect(goodsOf(r)).toMatchObject({ wood: 0, stone: 0, clay: 0 })
})
