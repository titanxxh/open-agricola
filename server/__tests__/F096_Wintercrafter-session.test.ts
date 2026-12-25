import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { loadTestCardImpls } from './_helpers/session-fixtures'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { resolveNonSkipChoice } from './_helpers/trigger-select'

const id = 'F096_Wintercrafter'

it.each([2, 3, 7, -1])('reserves two food before paying with %i', food => {
  const session = mixedSession(4, (s, p) => {
    p.occupationPlayed = [id, 'extra-fee']
    p.minorHand = food < 0 ? ['G071_DualField'] : ['__none__']
    s.availableMajorImprovements = ['Major_Fireplace1']
    p.resources.food = Math.max(0, food)
    for (const q of s.players) markAllWorkersUsed(s, q)
  })
  loadTestCardImpls(session, { 'extra-fee': { listeners: [{
    id: 'extra-fee', cardIds: ['extra-fee'], actions: ['improvement'], phases: ['computeCosts'],
    cardCostCandidateMandatory: true,
    deriveCardCostCandidate: ({ cardId }, c) => cardId === 'Major_Fireplace1' && !c.sources.includes('extra-fee')
      ? { ...c, resources: { food: 1 }, sources: ['extra-fee'] } : null,
  }] } })
  let choices = 0
  const r = autoAdvanceRoundEnd(session, { onChoice: () => {
    choices++
    return resolveNonSkipChoice(session, session.getState())
  } })
  const p = r.state.players[0]!
  expect(p.improvements.includes('Major_Fireplace1')).toBe(food >= 3)
  expect(p.minorPlayed.includes('G071_DualField')).toBe(food < 0)
  expect(choices > 0).toBe(food !== 2)
  expect(p.resources.begging).toBe(food === 2 ? 2 : food === 7 ? 0 : 4)
})

it('can spend food from the Joinery immediately before feeding', () => {
  const session = mixedSession(4, (s, p) => {
    p.occupationPlayed = [id]
    p.improvements = ['Major_Joinery']
    p.minorHand = ['__test_placeholder__']
    s.availableMajorImprovements = ['Major_Fireplace1']
    Object.assign(p.resources, { wood: 1, clay: 2, food: 0 })
    for (const player of s.players) markAllWorkersUsed(s, player)
  })
  const r = autoAdvanceRoundEnd(session, {
    onChoice: () => resolveNonSkipChoice(session, session.getState()),
  })
  const p = r.state.players[0]!
  expect(p.improvements).toContain('Major_Fireplace1')
  expect(p.resources).toMatchObject({ wood: 0, clay: 0, food: 0, begging: 4 })
})

it('can use food provided by Engineer to purchase a minor before feeding', () => {
  const session = mixedSession(4, (s, p) => {
    p.occupationPlayed = [id, 'F140_Engineer']
    p.minorHand = ['D044_ForestWell']
    Object.assign(p.resources, { stone: 1, food: 0 })
    s.availableMajorImprovements = []
    for (const player of s.players) markAllWorkersUsed(s, player)
  })
  const r = autoAdvanceRoundEnd(session, { onChoice: () => resolveNonSkipChoice(session, session.getState()) })
  const p = r.state.players[0]!
  expect(p.minorPlayed).toContain('D044_ForestWell')
  expect(p.resources).toMatchObject({ stone: 0, food: 0, begging: 3 })
})
