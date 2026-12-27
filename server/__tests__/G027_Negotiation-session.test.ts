import '../../shared/cards/register-all'
import { afterEach, expect, it } from 'vitest'
import type { GameState, PlayerState } from '../../shared/contract/types'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { restoreSession } from './_helpers/card-play-lifecycle'
import { cardSession, disposeCardSessions, goodsOf, ok, settle, waiting } from './_helpers/single-card-session'

const id = 'G027_Negotiation'
const OVEN = 'Major_ClayOven'
const FIREPLACE = 'Major_Fireplace1'
const HEARTH = 'Major_CookingHearth1'
const WELL = 'Major_Well'
afterEach(disposeCardSessions)

const negotiate = (configure: (player: PlayerState, state: GameState) => void = () => {}) =>
  cardSession({ round: 5, reveal: ['major-improvement'] }, (player, state) => {
    player.minorPlayed = [id]
    player.improvements = [OVEN]
    state.availableMajorImprovements = [WELL]
    configure(player, state)
  })
const optionsOf = (response: SessionResponse) => response.interaction.stateId === 'wait' ? response.interaction.request.options ?? [] : []
const choose = (session: GameSession, value: string) => settle(session, ok(session.resolveChoice(0, value)))
const offer = (response: SessionResponse) => optionsOf(response).find(option => option.labelParams?.card === `{card:${id}}`)
const useCard = (session: GameSession, response: SessionResponse) => {
  const found = offer(response)
  expect(found, JSON.stringify(response.interaction)).toBeDefined()
  return choose(session, found!.value)
}
const until = (session: GameSession, response: SessionResponse, wanted: string) =>
  optionsOf(response).some(option => option.value === wanted) ? choose(session, wanted) : response
const majors = (response: SessionResponse) => response.state.players[0]!.improvements

it('returns a major improvement instead of paying, once per game, after a reload', () => {
  const session = negotiate((_player, state) => { state.availableMajorImprovements = [WELL, HEARTH] })
  const opened = useCard(session, ok(session.takeAction(0, 'major-improvement')))
  expect(opened.state.availableMajorImprovements).toContain(OVEN)
  const restored = restoreSession(session)
  expect(optionsOf(restored.getState()).map(({ value }) => value).sort()).toEqual([HEARTH, WELL])
  const built = choose(restored, WELL)
  expect(majors(built)).toEqual([WELL])
  expect(goodsOf(built)).toMatchObject({ wood: 0, stone: 0 })
  restored.dispose()
})

it('lets the player choose which major improvement to return and keeps the others', () => {
  const session = negotiate((player, state) => {
    player.improvements = [FIREPLACE, OVEN]
    state.availableMajorImprovements = [HEARTH]
  })
  const choosing = useCard(session, ok(session.takeAction(0, 'major-improvement')))
  expect(waiting(choosing).sourceCard).toBe(id)
  expect(optionsOf(choosing).map(({ labelKey }) => labelKey)).toEqual([`improvements.${FIREPLACE}.name`, `improvements.${OVEN}.name`])
  let built = until(session, choose(session, optionsOf(choosing)[1]!.value), HEARTH)
  if (!majors(built).includes(HEARTH)) built = choose(session, optionsOf(built)[0]!.value)
  expect(majors(built).toSorted()).toEqual([HEARTH, FIREPLACE])
  expect(built.state.availableMajorImprovements).toEqual([OVEN])
})

it('still lets the player pay the normal cost', () => {
  const session = negotiate(player => Object.assign(player.resources, { wood: 1, stone: 3 }))
  const menu = ok(session.takeAction(0, 'major-improvement'))
  expect(offer(menu)).toBeDefined()
  const declined = choose(session, optionsOf(menu).find(({ labelKey }) => labelKey === 'ui.interactionDoNotReplace')!.value)
  const built = until(session, declined, WELL)
  expect(majors(built)).toEqual([OVEN, WELL])
  expect(goodsOf(built)).toMatchObject({ wood: 0, stone: 0 })
})

it('works on a Minor Improvement action that Traveling Salesman opens to major improvements', () => {
  const session = negotiate(player => { player.occupationPlayed = ['H096_TravelingSalesman'] })
  const built = until(session, useCard(session, ok(session.takeAction(0, 'meeting-place'))), WELL)
  expect(majors(built)).toEqual([WELL])
})

it('works on a Minor Improvement action that Blueprint opens to a workshop', () => {
  const session = negotiate((player, state) => {
    player.minorPlayed = [id, 'C027_Blueprint']
    state.availableMajorImprovements = ['Major_Joinery', WELL]
  })
  const built = until(session, useCard(session, ok(session.takeAction(0, 'meeting-place'))), 'Major_Joinery')
  expect(majors(built)).toEqual(['Major_Joinery'])
})

const moorStack = (state: GameState, ...stackIds: string[]) => {
  state.majorImprovementSupply = state.majorImprovementSupply!.map(stack => {
    const cardIds = stackIds.includes(stack.stackId!) ? stack.cardIds.slice(1) : []
    return { ...stack, cardIds, visibleId: cardIds[0] ?? null }
  })
  state.availableMajorImprovements = state.majorImprovementSupply.flatMap(({ visibleId }) => visibleId ?? [])
}
const moorGame = (stackIds: string[], improvements: string[]) =>
  cardSession({ round: 5, reveal: ['major-improvement'], moor: true }, (player, state) => {
    player.minorPlayed = [id]
    player.improvements = improvements
    moorStack(state, ...stackIds)
  })

it('is not offered when the returned major improvement would cover the only one left to build', () => {
  expect(moorGame(['moor-clay-oven'], [OVEN]).takeAction(0, 'major-improvement').ok).toBe(false)
})

it('offers only returns that leave a major improvement to build', () => {
  const session = moorGame(['moor-clay-oven'], [OVEN, 'Major_Joinery'])
  const built = until(session, useCard(session, ok(session.takeAction(0, 'major-improvement'))), 'Major_Moor_HeatingOven')
  expect(majors(built)).toEqual([OVEN, 'Major_Moor_HeatingOven'])
})

it('leaves out the major improvement that the returned one covers', () => {
  const session = moorGame(['moor-clay-oven', 'moor-well'], [OVEN])
  const built = until(session, useCard(session, ok(session.takeAction(0, 'major-improvement'))), 'Major_Moor_VillageChurch')
  expect(majors(built)).toEqual(['Major_Moor_VillageChurch'])
})

it('returns a played minor improvement that counts as a major one', () => {
  const session = negotiate(player => {
    player.improvements = []
    player.minorPlayed = [id, 'D025_WitchesDanceFloor']
  })
  const built = until(session, useCard(session, ok(session.takeAction(0, 'major-improvement'))), WELL)
  expect(majors(built)).toEqual([WELL])
  expect(built.state.players[0]!.minorPlayed).toEqual([id])
  expect(built.state.availableMajorImprovements).toEqual([])
})

it('names both a major improvement and a minor one that counts as major', () => {
  const session = negotiate(player => { player.minorPlayed = [id, 'D025_WitchesDanceFloor'] })
  const choosing = useCard(session, ok(session.takeAction(0, 'major-improvement')))
  expect(optionsOf(choosing).map(({ labelKey }) => labelKey)).toEqual([`improvements.${OVEN}.name`, 'minorImprovements.D025_WitchesDanceFloor.name'])
})

it.each<[string, (player: PlayerState, state: GameState) => void]>([
  ['after it was used', player => { player.cardStates = { [id]: { flagged: true } } }],
  ['without a major improvement to return', player => { player.improvements = [] }],
  ['when the only played minor improvement does not count as major', player => { player.improvements = []; player.minorPlayed = [id, 'A030_BakingSheet'] }],
  ['without the card', player => { player.minorPlayed = [] }],
  ['when no major improvement is left', (_player, state) => { state.availableMajorImprovements = [] }],
])('does not open the action %s', (_name, configure) => {
  expect(negotiate(configure).takeAction(0, 'major-improvement').ok).toBe(false)
})

it('is not offered when only minor improvements can be played', () => {
  const session = negotiate(player => { player.minorHand = ['A030_BakingSheet'] })
  expect(offer(ok(session.takeAction(0, 'meeting-place')))).toBeUndefined()
})
