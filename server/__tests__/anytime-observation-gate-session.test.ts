import assert from 'node:assert/strict'
import { afterEach, describe, expect, it } from 'vitest'
import { drawOrdinaryCardsAction } from '../../shared/actions/effects/internal/draw-ordinary-cards'
import type { GameState } from '../../shared/contract/types'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { assertRejectedUnchanged, getChoiceOptions } from './_helpers/session-assertions'
import { createWorkSession } from './_helpers/session-fixtures'

const HAMMER = 'D014_HammerCrusher'
const MONK = 'CFL034_FranciscanMonk'
const EXCHANGE = `${MONK}-exchange`
const PIGGY = 'E027_PiggyBank'
const PIGGY_ANYTIME = 'E27-piggy-bank-anytime'
const FRESHMAN = 'A097_Freshman'
const TOP = 'A119_FirewoodCollector'
const UNFINISHED = 'anytime action unavailable while a required step is unfinished'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (state: GameState) => void) => {
  const session = createWorkSession({
    seed: 2200,
    configure: state => {
      state.round = 6
      state.roundActionOrder[0] = 'house-redevelopment'
      state.currentPlayerIndex = 0
      const owner = state.players[0]!
      owner.houseType = 'clay'
      owner.resources = { ...owner.resources, clay: 3, reed: 1, stone: 3, food: 2 }
      configure(state)
    },
  })
  sessions.push(session)
  return session
}

const monkSession = () => setup(state => {
  const owner = state.players[0]!
  owner.minorPlayed = [HAMMER]
  owner.occupationPlayed = [MONK]
  owner.minorHand = ['A016_RammedClay', 'C004_WritingBoards']
  owner.occupationHand = ['__test_placeholder__']
  state.ordinaryCardDecks.occupation = [TOP, 'A131_CraftTeacher']
})

const freshmanSession = () => setup(state => {
  const owner = state.players[0]!
  owner.minorPlayed = [HAMMER, PIGGY]
  owner.occupationPlayed = [FRESHMAN]
  owner.cardStates[PIGGY] = { counters: { food: 6 } }
  owner.occupationHand = [TOP]
  owner.resources.grain = 2
})

const anytimeIds = (response: SessionResponse) =>
  response.interaction.stateId === 'wait' || response.interaction.stateId === 'idle'
    ? response.interaction.anytimeActions.map(entry => entry.id) : []

const toRoomPrompt = (session: GameSession) => {
  const offer = session.takeAction(0, 'house-redevelopment')
  expect(offer.interaction).toMatchObject({ stateId: 'wait', promptKey: 'ui.interactionHammerCrusherBuild' })
  const build = getChoiceOptions(offer).find(option => option.value !== '__skip__')
  assert.ok(build)
  const rooms = session.resolveChoice(0, build.value)
  expect(rooms.ok, rooms.error).toBe(true)
  expect(rooms.interaction).toMatchObject({ stateId: 'wait', promptKey: 'ui.interactionRoomSelect', request: { kind: 'farm-select' } })
  return rooms
}

describe('#2200 anytime Protected Observation under an unfinished mandatory step', () => {
  it('hides and refuses CFL034_FranciscanMonk-exchange while the D014_HammerCrusher renovation is unfinished', () => {
    const session = monkSession()
    expect(anytimeIds(session.getState())).toContain(EXCHANGE)
    const rooms = toRoomPrompt(session)
    expect(anytimeIds(rooms)).not.toContain(EXCHANGE)
    expect(anytimeIds(rooms)).toContain('discard-goods')
    expect(rooms.interaction.allowedCommands).toEqual(expect.arrayContaining(['undoStep', 'undoAction', 'takeAnytimeAction']))
    expect(assertRejectedUnchanged(session, () => session.takeAnytimeAction(0, EXCHANGE)).error).toBe(UNFINISHED)

    const tiles = rooms.interaction.stateId === 'wait' && rooms.interaction.request.kind === 'farm-select'
      ? rooms.interaction.request.farm.selectableTiles : []
    assert.ok(tiles[0])
    const built = session.commitSelectionChoice(0, { rooms: [tiles[0]] })
    expect(built.ok, built.error).toBe(true)
  })

  it('refuses the draw of an exchange already started before the gate and lets undo leave it', () => {
    const session = monkSession()
    const playersAtRooms = JSON.stringify(toRoomPrompt(session).state.players)
    const declared = drawOrdinaryCardsAction.producesProtectedObservation
    delete drawOrdinaryCardsAction.producesProtectedObservation
    let offer: SessionResponse
    try {
      offer = session.takeAnytimeAction(0, EXCHANGE)
    } finally {
      drawOrdinaryCardsAction.producesProtectedObservation = declared
    }
    expect(offer.ok, offer.error).toBe(true)
    expect(offer.interaction).toMatchObject({ stateId: 'wait', promptKey: 'ui.interactionDiscardFromHand' })

    const refused = assertRejectedUnchanged(session, () => session.resolveChoice(0, 'C004_WritingBoards'))
    expect(refused.error).toBe(UNFINISHED)
    expect(refused.state.ordinaryCardDecks.occupation[0]).toBe(TOP)
    const back = session.undoStep()
    expect(back.ok, back.error).toBe(true)
    expect(back.interaction).toMatchObject({ stateId: 'wait', promptKey: 'ui.interactionRoomSelect' })
    expect(JSON.stringify(back.state.players)).toBe(playersAtRooms)
  })

  it('keeps cooking available at the gated prompt', () => {
    const session = setup(state => {
      const owner = state.players[0]!
      owner.minorPlayed = [HAMMER]
      owner.occupationPlayed = [MONK]
      owner.improvements = ['Major_Fireplace2']
      owner.resources.sheep = 1
      owner.minorHand = ['A016_RammedClay']
      owner.occupationHand = ['__test_placeholder__']
      state.ordinaryCardDecks.occupation = [TOP]
    })
    const rooms = toRoomPrompt(session)
    expect(anytimeIds(rooms)).toEqual(expect.arrayContaining(['discard-goods', 'exchange']))
    expect(anytimeIds(rooms)).not.toContain(EXCHANGE)
  })

  it('refuses the E027_PiggyBank → A097_Freshman occupation play at settlement and keeps the state', () => {
    const session = freshmanSession()
    const rooms = toRoomPrompt(session)
    expect(anytimeIds(rooms)).toContain(PIGGY_ANYTIME)
    const majors = session.takeAnytimeAction(0, PIGGY_ANYTIME)
    expect(majors.ok, majors.error).toBe(true)
    const replace = session.resolveChoice(0, 'Major_ClayOven')
    expect(replace.interaction).toMatchObject({ stateId: 'wait', promptKey: 'ui.interactionSelectReplacement' })
    const freshman = getChoiceOptions(replace).find(option => option.sourceCard === FRESHMAN)
    assert.ok(freshman)

    const refused = assertRejectedUnchanged(session, () => session.resolveChoice(0, freshman.value))
    expect(refused.error).toBe(UNFINISHED)
    expect(refused.state.players[0]!.occupationHand).toEqual([TOP])
    expect(refused.state.pendingUndoBoundary).not.toBe(true)
    expect(session.getOutcomeRehearsalOffer(0)).toBeUndefined()

    const bake = getChoiceOptions(replace).find(option => option.sourceCard !== FRESHMAN)
    assert.ok(bake)
    expect(session.resolveChoice(0, bake.value).ok).toBe(true)
  })

  it('lets A097_Freshman play the occupation through E027_PiggyBank when no mandatory step is unfinished', () => {
    const session = freshmanSession()
    const majors = session.takeAnytimeAction(0, PIGGY_ANYTIME)
    expect(majors.ok, majors.error).toBe(true)
    const replace = session.resolveChoice(0, 'Major_ClayOven')
    const freshman = getChoiceOptions(replace).find(option => option.sourceCard === FRESHMAN)
    assert.ok(freshman)
    const played = session.resolveChoice(0, freshman.value)
    expect(played.ok, played.error).toBe(true)
    expect(played.state.players[0]!.occupationPlayed).toContain(TOP)
  })

  it('still offers and runs CFL034_FranciscanMonk-exchange with no unfinished mandatory step', () => {
    const session = monkSession()
    const plow = session.takeAction(0, 'farmland')
    expect(plow.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'farm-select' } })
    expect(anytimeIds(plow)).toContain(EXCHANGE)
    const offer = session.takeAnytimeAction(0, EXCHANGE)
    expect(offer.ok, offer.error).toBe(true)
    const drawn = session.resolveChoice(0, 'C004_WritingBoards')
    expect(drawn.ok, drawn.error).toBe(true)
    expect(drawn.state.players[0]!.occupationHand).toContain(TOP)
    expect(drawn.interaction).toMatchObject({ stateId: 'wait', promptKey: 'ui.interactionPlowSelect' })
    expect(drawn.interaction.allowedCommands).toContain('commitSelection')
  })
})
