import assert from 'node:assert/strict'
import { afterEach, describe, expect, it } from 'vitest'
import type { GameState } from '../../shared/contract/types'
import type { GameSession } from '../game/authoritative-session'
import { playMinor, playOccupation, sessionOptions } from './_helpers/card-regression-session'
import { confirmTurns } from './_helpers/classic-fl'
import { assertRejectedUnchanged, assertUndoRestored, undoRuleSnapshot } from './_helpers/session-assertions'
import { createWorkSession } from './_helpers/session-fixtures'

const MONK = 'CFL034_FranciscanMonk'
const EXCHANGE = MONK + '-exchange'
const CLAY = 'A016_RammedClay'
const BOARDS = 'C004_WritingBoards'
const TOP = 'A119_FirewoodCollector'
const NEXT = 'A131_CraftTeacher'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

function setup(configure?: (state: GameState) => void) {
  const session = createWorkSession({
    seed: 3401,
    configure: state => {
      const owner = state.players[0]!
      owner.occupationHand = [MONK]
      owner.minorHand = [CLAY, BOARDS]
      Object.assign(owner.resources, { food: 3, grain: 0, begging: 1 })
      state.ordinaryCardDecks.occupation = [TOP, NEXT]
      configure?.(state)
    },
  })
  sessions.push(session)
  return session
}

describe('CFL034 Franciscan Monk', () => {
  it.each([true, false])('gains grain before the optional begging discard (accept %s)', accept => {
    const session = setup()
    const offer = playOccupation(session, MONK)
    expect(offer.ok, offer.error).toBe(true)
    expect(offer.state.players[0]!.resources).toMatchObject({ grain: 1, begging: 1 })
    expect(offer.interaction).toMatchObject({ stateId: 'wait', playerIndex: 0, sourceCard: MONK, request: { kind: 'choice' } })
    const options = sessionOptions(offer)
    expect(options.map(option => option.value)).toContain('__skip__')
    const discard = options.find(option => option.value !== '__skip__' && !option.disabled)
    assert(discard)

    const result = session.resolveChoice(0, accept ? discard.value : '__skip__')
    expect(result.ok, result.error).toBe(true)
    expect(result.state.players[0]!.resources).toMatchObject({ grain: 1, begging: accept ? 0 : 1 })
    expect(result.state.players[0]!.occupationPlayed).toContain(MONK)
    expect(result.state.log).toContainEqual(expect.objectContaining({
      key: 'log.playOccupation', params: expect.objectContaining({ occupations: MONK }),
    }))
    expect(result.scores?.[0]?.categories.find(category => category.key === 'beggings')?.total).toBeCloseTo(accept ? 0 : -3)
  })

  it('exchanges a minor during plowing, privately reports both hands, and protects the draw from action undo', () => {
    const session = setup(state => { state.players[0]!.resources.begging = 0 })
    const played = playOccupation(session, MONK)
    expect(played.ok, played.error).toBe(true)
    expect(played.state.players[0]!.resources.grain).toBe(1)
    expect(played.interaction.request.kind).toBe('confirm-next-player')
    confirmTurns(session, played)
    confirmTurns(session, session.takeAction(1, 'day-laborer'))

    const plow = session.takeAction(0, 'farmland')
    expect(plow.interaction.request.kind).toBe('farm-select')
    expect(plow.interaction.anytimeActions).toContainEqual(expect.objectContaining({ id: EXCHANGE, sourceCard: MONK }))
    const offer = session.takeAnytimeAction(0, EXCHANGE)
    expect(offer.interaction).toMatchObject({
      stateId: 'wait', playerIndex: 0, sourceCard: MONK,
      promptKey: 'ui.interactionDiscardFromHand', request: { kind: 'choice' },
    })
    expect(sessionOptions(offer).map(option => option.value)).toEqual([CLAY, BOARDS])
    assertRejectedUnchanged(session, () => session.resolveChoice(0, TOP))

    const result = session.resolveChoice(0, BOARDS)
    expect(result.ok, result.error).toBe(true)
    const owner = result.state.players[0]!
    expect(owner.minorHand).toEqual([CLAY])
    expect(owner.occupationHand).toEqual([TOP])
    expect(result.state.ordinaryCardDecks.occupation).toEqual([NEXT])
    expect(result.privateEvents).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: 'private.handChanged', recipientPlayerId: owner.id, sourceCard: MONK, cardType: 'minor', cardIds: [BOARDS] }),
      expect.objectContaining({ type: 'private.handChanged', recipientPlayerId: owner.id, sourceCard: MONK, cardType: 'occupation', cardIds: [TOP] }),
    ]))
    expect(JSON.stringify(result.state.log)).not.toContain(BOARDS)
    expect(JSON.stringify(result.state.log)).not.toContain(TOP)
    expect(result.interaction.request.kind).toBe('farm-select')
    assertRejectedUnchanged(session, () => session.undoAction(0))
  })

  it.each(['empty minor hand', 'empty occupation deck', 'Lantern House'])('hides the exchange with %s', reason => {
    const session = setup(state => {
      const owner = state.players[0]!
      owner.occupationPlayed = [MONK]
      owner.occupationHand = ['__test_placeholder__']
      if (reason === 'empty minor hand') owner.minorHand = [CLAY]
      if (reason === 'empty occupation deck') state.ordinaryCardDecks.occupation = []
      if (reason === 'Lantern House') owner.minorPlayed = ['C035_LanternHouse']
    })
    if (reason === 'empty minor hand') {
      const played = playMinor(session, CLAY)
      expect(played.state.players[0]!.minorHand).toEqual([])
      confirmTurns(session, played)
      confirmTurns(session, session.takeAction(1, 'day-laborer'))
    }
    expect(session.state.currentPlayerIndex).toBe(0)
    expect(session.getState().interaction.anytimeActions.map(action => action.id)).not.toContain(EXCHANGE)
    assertRejectedUnchanged(session, () => session.takeAnytimeAction(0, EXCHANGE))
  })

  it('keeps the undisclosed deck and hands intact when undoing Farmland at the discard prompt', () => {
    const session = setup(state => {
      state.players[0]!.occupationPlayed = [MONK]
      state.players[0]!.occupationHand = ['__test_placeholder__']
    })
    const before = undoRuleSnapshot(session.getState())
    expect(session.takeAction(0, 'farmland').interaction.request.kind).toBe('farm-select')
    const offer = session.takeAnytimeAction(0, EXCHANGE)
    expect(offer.interaction).toMatchObject({ stateId: 'wait', promptKey: 'ui.interactionDiscardFromHand' })
    assertUndoRestored(before, session.undoAction(0))
  })

  it('can undo a later placement but cannot cross a deck disclosure between worker actions', () => {
    const session = setup(state => {
      state.players[0]!.occupationPlayed = [MONK]
      state.players[0]!.occupationHand = ['__test_placeholder__']
    })
    expect(session.getState().interaction.stateId).toBe('idle')
    const offer = session.takeAnytimeAction(0, EXCHANGE)
    expect(offer.ok, offer.error).toBe(true)
    const result = session.resolveChoice(0, BOARDS)
    expect(result.ok, result.error).toBe(true)
    expect(result.state.players[0]!.occupationHand).toEqual(['__test_placeholder__', TOP])
    expect(result.state.players[0]!.minorHand).toEqual([CLAY])
    expect(result.state.ordinaryCardDecks.occupation).toEqual([NEXT])
    assertRejectedUnchanged(session, () => session.undoStep(0))
    const afterDraw = undoRuleSnapshot(session.getState())
    expect(session.takeAction(0, 'farmland').interaction.request.kind).toBe('farm-select')
    assertUndoRestored(afterDraw, session.undoAction(0))
    assertRejectedUnchanged(session, () => session.undoStep(0))
  })
})
