import { playImprovement } from './_helpers/card-play-lifecycle'
import { afterEach, expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { flOptions } from './_helpers/classic-fl'
import { resolveNonSkipChoice } from './_helpers/trigger-select'
import { cardSession, disposeCardSessions, goodsOf, ok } from './_helpers/single-card-session'

afterEach(disposeCardSessions)

const id = 'G126_Contractor'

const tiles = [{ row: 0, col: 0 }, { row: 0, col: 1 }]

it.each(['double', 'mixed', 'three', 'single'])('one swap per room %s', mode => {
  const session = mixedSession(6, (_, p) => {
    p.occupationPlayed = [id]
    Object.assign(p.resources, { wood: mode === 'mixed' ? 9 : mode === 'single' ? 4 : 8, reed: mode === 'mixed' || mode === 'three' ? 3 : mode === 'single' ? 2 : 4 })
  })
  let r = session.takeAction(0, 'farm-expansion')
  if (flOptions(r).some(o => o.labelKey === 'actions.construct.name')) r = resolveNonSkipChoice(session, r)
  ok(r)
  r = session.commitSelectionChoice(0, { rooms: mode === 'single' ? tiles.slice(0, 1) : tiles })
  if (mode === 'three') { expect(r.ok).toBe(false); return }
  ok(r)
  expect(goodsOf(r)).toMatchObject({ food: mode === 'single' ? 9 : 8, wood: 0, reed: 0 })
})

it.each(['minor', 'major', 'renovation'])('replace on %s', mode => {
  const session = mixedSession(14, (s, p) => {
    p.occupationPlayed = [id]
    p.minorHand = ['B065_GrainDepot']
    s.availableMajorImprovements = mode === 'major' ? ['Major_Fireplace1'] : []
    p.resources.clay = mode === 'renovation' ? 2 : 1
  })
  const r = session.takeAction(0, mode === 'renovation' ? 'house-redevelopment' : 'major-improvement')
  if (mode === 'minor') { expect(r.ok).toBe(false); return }
  ok(r)
  expect(goodsOf(r)).toMatchObject({ food: 9, clay: 0 })
})

it.each([true, false])('upgrade with a fireplace or food substitution %s', swap => {
  const session = mixedSession(9, (s, p) => {
    p.occupationPlayed = [id]
    p.improvements = ['Major_Fireplace1']
    s.availableMajorImprovements = ['Major_CookingHearth1']
    p.minorHand = ['__test_placeholder__']
    Object.assign(p.resources, { food: 2, clay: 3 })
  })
  let r = session.takeAction(0, 'major-improvement')
  const opts = flOptions(r)
  expect(opts, JSON.stringify(opts)).toHaveLength(2)
  const choice = opts.find(o => o.effectPreview?.kind === 'payment' && Boolean(o.effectPreview.resourcesPaid.food) === swap)
  expect(choice, JSON.stringify(opts)).toBeDefined()
  r = session.resolveChoice(0, choice!.value)
  const p = r.state.players[0]!
  expect(p.improvements).toContain('Major_CookingHearth1')
  expect(p.improvements.includes('Major_Fireplace1')).toBe(swap)
  expect(p.resources).toMatchObject({ food: swap ? 1 : 2, clay: swap ? 0 : 3 })
})

it('replaces one material on an upgrade that also counts as major', () => {
  const card = 'D060_LargePottery'
  const session = cardSession({ round: 6, reveal: ['major-improvement'] }, p => {
    p.occupationPlayed = [id]
    p.improvements = ['Major_Pottery']
    p.minorHand = [card]
    p.resources.stone = 1
    p.resources.food = 1
  })
  const result = playImprovement(session, card)
  expect(result.state.players[0]!.minorPlayed).toContain(card)
  expect(goodsOf(result)).toMatchObject({ food: 0, stone: 0 })
})
