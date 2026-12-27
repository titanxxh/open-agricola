import '../../shared/cards/register-all'
import { afterEach, expect, it } from 'vitest'
import type { GameState, PlayerState } from '../../shared/contract/types'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { restoreSession } from './_helpers/card-play-lifecycle'
import { cardSession, disposeCardSessions, goodsOf, ok, settle, stock } from './_helpers/single-card-session'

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
const majors = (response: SessionResponse) => response.state.players[0]!.improvements
const payments = (response: SessionResponse) => optionsOf(response).flatMap(option =>
  option.effectPreview?.kind === 'payment' ? [{ value: option.value, ...option.effectPreview }] : [])
const openMajors = (session: GameSession, wanted: string, space = 'major-improvement') => {
  const menu = settle(session, ok(session.takeAction(0, space)))
  return optionsOf(menu).some(option => option.value === wanted) ? choose(session, wanted) : menu
}
const payReturning = (session: GameSession, response: SessionResponse, cardId: string) => {
  const option = payments(response).find(({ cardUsed }) => cardUsed === cardId)
  return option ? choose(session, option.value) : response
}

it('returns a major improvement instead of paying, once per game', () => {
  const session = negotiate((_player, state) => { state.availableMajorImprovements = [WELL, 'Major_Joinery'] })
  const built = payReturning(session, openMajors(session, WELL), OVEN)
  expect(majors(built)).toEqual([WELL])
  expect(goodsOf(built)).toMatchObject({ wood: 0, stone: 0 })
  expect(built.state.availableMajorImprovements.toSorted()).toEqual([OVEN, 'Major_Joinery'])
  expect(built.state.players[0]!.cardStates[id]?.flagged).toBe(true)
  expect(built.state.events.find(event => event.type === 'card.played')).toMatchObject({
    cardId: WELL, payment: { returnedCardId: OVEN, bonusSources: [id] },
  })
})

it('lets the player choose which major improvement to return, also after a reload', () => {
  const session = negotiate(player => { player.improvements = [FIREPLACE, OVEN] })
  const choosing = openMajors(session, WELL)
  expect(payments(choosing).toSorted((a, b) => a.cardUsed!.localeCompare(b.cardUsed!)))
    .toEqual([OVEN, FIREPLACE].map(cardUsed => expect.objectContaining({ cardUsed, sourceCards: [id] })))
  const restored = restoreSession(session)
  const built = payReturning(restored, restored.getState(), OVEN)
  expect(majors(built)).toEqual([FIREPLACE, WELL])
  expect(built.state.availableMajorImprovements).toEqual([OVEN])
  restored.dispose()
})

it('still lets the player pay the normal cost and keeps the card for later', () => {
  const session = negotiate(player => Object.assign(player.resources, { wood: 1, stone: 3 }))
  const choosing = openMajors(session, WELL)
  expect(payments(choosing)).toHaveLength(2)
  const built = choose(session, payments(choosing).find(({ cardUsed }) => !cardUsed)!.value)
  expect(majors(built)).toEqual([OVEN, WELL])
  expect(goodsOf(built)).toMatchObject({ wood: 0, stone: 0 })
  expect(built.state.players[0]!.cardStates[id]?.flagged).toBeFalsy()
})

it('is not spent when a Cooking Hearth already takes back a Fireplace on its own', () => {
  const session = negotiate((player, state) => {
    player.improvements = [FIREPLACE, OVEN]
    state.availableMajorImprovements = [HEARTH]
  })
  const choosing = openMajors(session, HEARTH)
  expect(payments(choosing).map(({ cardUsed, sourceCards }) => [cardUsed, sourceCards])).toEqual(
    expect.arrayContaining([[FIREPLACE, undefined], [OVEN, [id]]]))
  const built = payReturning(session, choosing, FIREPLACE)
  expect(majors(built)).toEqual([OVEN, HEARTH])
  expect(built.state.players[0]!.cardStates[id]?.flagged).toBeFalsy()
})

it('does not get around a card that makes the player spend stone', () => {
  const session = cardSession({ round: 6, reveal: ['western-quarry'] }, (player, state) => {
    player.minorPlayed = [id, 'A023_StoneCompany']
    player.improvements = [OVEN]
    state.availableMajorImprovements = [WELL]
    stock(state, 'western-quarry', { stone: 2 })
  })
  const response = settle(session, ok(session.takeAction(0, 'western-quarry')))
  expect(majors(response)).toEqual([OVEN])
  expect(optionsOf(response).some(option => option.value === WELL)).toBe(false)
})

it.each([
  ['Traveling Salesman opens to major improvements', 'H096_TravelingSalesman', WELL],
  ['Blueprint opens to a workshop', 'C027_Blueprint', 'Major_Joinery'],
])('works on a Minor Improvement action that %s', (_name, card, wanted) => {
  const session = negotiate((player, state) => {
    if (card.startsWith('H')) player.occupationPlayed = [card]
    else player.minorPlayed = [id, card]
    state.availableMajorImprovements = ['Major_Joinery', WELL]
  })
  let menu = settle(session, ok(session.takeAction(0, 'meeting-place')))
  if (!optionsOf(menu).some(option => option.value === wanted) && !payments(menu).length && optionsOf(menu).length) {
    menu = choose(session, optionsOf(menu).find(option => option.value !== '__skip__')!.value)
  }
  const chosen = optionsOf(menu).some(option => option.value === wanted) ? choose(session, wanted) : menu
  expect(majors(payReturning(session, chosen, OVEN))).toEqual([wanted])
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

it('builds the major improvement that lies under the returned one', () => {
  const session = moorGame(['moor-clay-oven'], [OVEN])
  const built = payReturning(session, openMajors(session, 'Major_Moor_HeatingOven'), OVEN)
  expect(majors(built)).toEqual(['Major_Moor_HeatingOven'])
  const stack = built.state.majorImprovementSupply!.find(({ stackId }) => stackId === 'moor-clay-oven')!
  expect(stack).toMatchObject({ visibleId: OVEN, cardIds: [OVEN] })
})

it.each([
  ['minor improvement', 'D025_WitchesDanceFloor'],
  ['Potter', 'H140_Potter'],
  ['Basketmaker', 'H158_Basketmaker'],
])('removes a returned %s that counts as a major improvement', (_name, cardId) => {
  const session = negotiate(player => {
    player.improvements = []
    if (cardId.startsWith('H')) player.occupationPlayed = [cardId, 'B121_Geologist']
    else player.minorPlayed = [id, cardId]
  })
  const built = payReturning(session, openMajors(session, WELL), cardId)
  const player = built.state.players[0]!
  expect(majors(built)).toEqual([WELL])
  expect([...player.minorPlayed, ...player.occupationPlayed, ...player.occupationHand, ...player.minorHand]).not.toContain(cardId)
  expect(player.occupationPlayed).toEqual(cardId.startsWith('H') ? ['B121_Geologist'] : [])
  expect(built.state.availableMajorImprovements).toEqual([])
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

it('is not offered for a minor improvement', () => {
  const session = negotiate(player => { player.minorHand = ['A030_BakingSheet', 'A006_StorageBarn'] })
  const menu = settle(session, ok(session.takeAction(0, 'meeting-place')))
  expect(JSON.stringify(menu.interaction)).not.toContain(id)
})
