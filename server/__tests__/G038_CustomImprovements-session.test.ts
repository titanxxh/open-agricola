import { confirmTurns } from './_helpers/classic-fl'
import { loadTestCardImpls } from './_helpers/session-fixtures'
import { playMinor } from './_helpers/card-regression-session'
import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playImprovement } from './_helpers/card-play-lifecycle'
import { bonusPointsOn } from './_helpers/single-card-session'

const id = 'G038_CustomImprovements'

it.each(['self', 'self minor', 'other', 'other minor', 'major'])('bonus for %s', mode => {
  const card = mode.startsWith('self') ? id : mode === 'major' ? 'Major_Fireplace1' : 'G071_DualField'
  const session = mixedSession(6, (_, p) => {
    p.occupationPlayed = ['A098_StableArchitect', 'A100_Curator']
    if (!mode.startsWith('self')) p.minorPlayed = [id]
    if (mode === 'major') p.resources.clay = 2
    else p.minorHand = [card]
  })
  const r = playImprovement(session, card, mode.endsWith('minor') ? 'meeting-place' : 'major-improvement')
  const p = r.state.players[0]!
  expect([...p.minorPlayed, ...p.improvements]).toContain(card)
  expect(bonusPointsOn(r, id)).toBe(Number(mode === 'self' || mode === 'other'))
})

it.each([true, false])('self played by a granted action with major access %s', major => {
  const sourceCard = 'H004_BuildingMaterial'
  const session = mixedSession(6, (s, p) => {
    p.occupationPlayed = ['A098_StableArchitect', 'A100_Curator']
    p.minorHand = [sourceCard, id]
    s.availableMajorImprovements = []
  })
  loadTestCardImpls(session, { [sourceCard]: { effect: { id: sourceCard, onBuy: () => ({
    type: 'leaf', actionId: 'improvement', sourceCard, actionContext: { trueAction: true },
    params: { types: major ? ['major', 'minor'] : ['minor'], allowedPurchases: [id] },
  }) } } })
  const r = playMinor(session, sourceCard)
  const p = r.state.players[0]!
  expect(p.minorPlayed, JSON.stringify(r.interaction).slice(0, 280)).toContain(id)
  expect(bonusPointsOn(r, id)).toBe(Number(major))
})

it('forgets a prior major action before playing itself from Meeting Place', () => {
  const session = mixedSession(6, (_, p) => {
    p.occupationPlayed = ['A098_StableArchitect', 'A100_Curator']
    p.minorHand = ['G071_DualField', id]
  })
  const first = playImprovement(session, 'G071_DualField')
  expect(first.state.players[0]!.minorPlayed).toContain('G071_DualField')
  confirmTurns(session, first)
  confirmTurns(session, session.takeAction(1, 'day-laborer'))
  const r = playImprovement(session, id, 'meeting-place')
  expect(r.state.players[0]!.minorPlayed).toContain(id)
  expect(bonusPointsOn(r, id)).toBe(0)
})
