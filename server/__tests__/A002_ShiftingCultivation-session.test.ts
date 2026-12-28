import { afterEach, describe, expect, it } from 'vitest'
import { GameSession, type SessionResponse } from '../game/authoritative-session'
import { setWorkersAtHome } from '../../shared/domain/player'
import { stabilizeRandomHands } from './_helpers/stabilize-random-hands'

import '../../shared/cards/A/A002_ShiftingCultivation'
import '../../shared/cards/C/C037_DwellingMound'
import assert from 'node:assert/strict'
import { assertRejectedUnchanged, assertUndoRestored, undoRuleSnapshot } from './_helpers/negative-rule-audit'
import * as audit02Immediate from './_helpers/audit/ae-negative-02-immediate'
import { createWorkSession } from './_helpers/session-fixtures'
import { captureStateWithHistory } from '../../shared/session/history-streams'
import { rehydrateState, serializeSessionSnapshot } from '../../shared/session/serialization'

const CARD_ID = 'A002_ShiftingCultivation'

const setup = (food: number) => {
  const session = new GameSession(2, undefined, { playerCount: 2 })
  const state = session.getState().state
  stabilizeRandomHands(state.players)
  state.currentPlayerIndex = 0
  state.round = 1
  state.roundPhase = 'work'
  const player = state.players[0]!
  setWorkersAtHome(state, player, 2)
  player.minorHand = [CARD_ID]
  player.resources.food = food
  session.loadState(state)
  return session
}

const openMinorPrompt = (session: GameSession) => {
  let response = session.takeAction(0, 'meeting-place')
  expect(response.ok, response.error).toBe(true)
  if (response.interaction.stateId !== 'wait') return response
  if (response.interaction.request.options?.some((option) => option.value === CARD_ID)) return response
  const improvement = response.interaction.request.options?.find((option) =>
    option.value.startsWith('action-improvement-'),
  )
  if (improvement) response = session.resolveChoice(0, improvement.value)
  return response
}

const cardOption = (response: SessionResponse) => response.interaction.stateId === 'wait'
  ? response.interaction.request.options?.find((option) => option.value === CARD_ID)
  : undefined

const playMinor = (session: GameSession) => {
  const response = openMinorPrompt(session)
  if (!response.state.players[0]!.minorHand.includes(CARD_ID)) return response
  const option = cardOption(response)
  expect(option).toBeDefined()
  return session.resolveChoice(0, option!.value)
}

describe('A002 Shifting Cultivation parity', () => {
  it('A002 S1: the paid plow rejects an occupied tile then accepts a legal retry and passes', () => {
    const session = setup(2)
    let response = playMinor(session)

    expect(response.ok, response.error).toBe(true)
    expect(response.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'farm-select' } })
    if (response.interaction.stateId !== 'wait' || response.interaction.request.kind !== 'farm-select') {
      throw new Error('expected plow selection')
    }
    expect(response.state.players[0]!.resources.food).toBe(0)
    expect(response.state.players[1]!.minorHand).toContain(CARD_ID)
    const occupied = response.state.players[0]!.roomTiles[0]!
    const rejected = session.commitSelectionChoice(0, { tile: occupied })
    expect(rejected.ok).toBe(false)
    expect(rejected.state.players[0]!.fields).toHaveLength(0)
    expect(rejected.interaction).toEqual(response.interaction)

    const tile = response.interaction.request.farm.selectableTiles[0]!
    response = session.commitSelectionChoice(0, { tile })

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.fields).toContainEqual({ ...tile, stacks: [] })
  })

  it('A002 S2: the paid plow cannot be declined after the card passes', () => {
    const session = setup(2)
    const pending = playMinor(session)
    expect(pending.interaction).toMatchObject({ stateId: 'wait', sourceCard: CARD_ID, request: { kind: 'farm-select' } })
    if (pending.interaction.stateId !== 'wait') return
    expect(pending.interaction.request.options?.some((option) => option.value === '__skip__') ?? false).toBe(false)

    assertRejectedUnchanged(session, () => session.resolveChoice(0, '__skip__'))
    assertRejectedUnchanged(session, () => session.commitSelectionChoice(0, {}))
    expect(session.getState().state.players[0]!.resources.food).toBe(0)
  })

  it.each([[0, false], [1, true]])('A002 S4: with %i unused farmyard tiles left the card is played: %s', (unused, played) => {
    const session = setup(2)
    const player = session.state.players[0]!
    const rooms = new Set(player.roomTiles.map((tile) => `${tile.row}-${tile.col}`))
    const free = Array.from({ length: 15 }, (_, index) => ({ row: Math.floor(index / 5), col: index % 5 }))
      .filter((tile) => !rooms.has(`${tile.row}-${tile.col}`))
    player.fields = free.slice(unused).map((tile) => ({ ...tile, stacks: [] }))
    session.loadState(session.state)
    const response = openMinorPrompt(session)
    expect(response.state.players[0]!.minorHand.includes(CARD_ID)).toBe(!played)
    expect(response.state.players[0]!.resources.food).toBe(played ? 0 : 2)
    expect(response.interaction.stateId === 'wait' && response.interaction.request.kind === 'farm-select').toBe(played)
  })

  it('A002 S3: less than two food keeps Shifting Cultivation unavailable', () => {
    const session = setup(1)
    const response = openMinorPrompt(session)

    expect(cardOption(response)).toBeUndefined()
    expect(response.state.players[0]!.resources.food).toBe(1)
    expect(response.state.players[0]!.fields).toHaveLength(0)
    expect(response.state.players[0]!.minorHand).toContain(CARD_ID)
    expect(response.state.players[1]!.minorHand).not.toContain(CARD_ID)
  })

  it.each([[2, false], [3, true]])('A002 S5: Dwelling Mound charges 1 food for the plow, so %i food lets the card be played: %s', (food, played) => {
    const session = setup(food)
    session.state.players[0]!.minorPlayed = ['C037_DwellingMound']
    session.loadState(session.state)
    const response = openMinorPrompt(session)
    expect(response.state.players[0]!.minorHand.includes(CARD_ID)).toBe(!played)
    expect(response.state.players[0]!.resources.food).toBe(played ? 1 : 2)
    if (!played) return
    const plowed = session.commitSelectionChoice(0, { tile: { row: 0, col: 1 } })
    expect(plowed.ok, plowed.error).toBe(true)
    expect(plowed.state.players[0]!.resources.food).toBe(0)
    expect(plowed.state.players[0]!.fields).toHaveLength(1)
  })
})

describe('standard solo passing continuation', () => {
  const sessions: GameSession[] = []
  afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

  const make = (playerCount: number) => {
    const session = createWorkSession({ seed: 42, options: { playerCount }, configure(state) {
      for (const player of state.players) {
        player.resources = {
          food: 0, wood: 0, clay: 0, reed: 0, stone: 0, grain: 0,
          vegetable: 0, sheep: 0, boar: 0, cattle: 0, begging: 0,
        }
      }
      state.players[0]!.resources.food = 2
      state.players[0]!.minorHand = [CARD_ID]
      state.ordinaryCardDecks.minor = state.ordinaryCardDecks.minor.filter(id => id !== CARD_ID)
    } })
    sessions.push(session)
    return session
  }

  it.each([1, 2])('restores the paid plow pending with an exhausted hand at %i participants', playerCount => {
    const session = make(playerCount)
    const before = undoRuleSnapshot(session.getState())
    const score = session.getState().scores![0]!.total
    const pending = playMinor(session)
    expect(pending.ok, pending.error).toBe(true)
    expect(pending.interaction).toMatchObject({
      stateId: 'wait', sourceCard: CARD_ID, request: { kind: 'farm-select', farm: { farmType: 'plow' } },
    })
    expect(pending.state.players[0]!.resources.food).toBe(0)
    expect(pending.state.players[0]!.minorHand).toEqual([])
    const savedState = captureStateWithHistory(pending.state)
    const savedInteraction = structuredClone(pending.interaction)
    const saved = session.withCtx(() => serializeSessionSnapshot(session.state, session))
    const restored = new GameSession(rehydrateState(JSON.parse(JSON.stringify(saved))))
    sessions.push(restored)
    expect(captureStateWithHistory(restored.getState().state)).toEqual(savedState)
    expect(restored.getState().interaction).toEqual(savedInteraction)
    expect(restored.getState().state.players[0]!.minorHand).toEqual([])

    const undoMetadata = {
      historyLength: restored.getState().historyLength,
      hasActionStartSnapshot: restored.getState().hasActionStartSnapshot,
    }
    for (let attempt = 0; attempt < 2; attempt++) {
      const rejected = assertRejectedUnchanged(restored, () => restored.commitSelectionChoice(0, { tile: { row: 2, col: 0 } }))
      expect({ historyLength: rejected.historyLength, hasActionStartSnapshot: rejected.hasActionStartSnapshot }).toEqual(undoMetadata)
    }
    if (playerCount === 2) {
      assertRejectedUnchanged(restored, () => restored.commitSelectionChoice(1, { tile: { row: 0, col: 1 } }))
      assertRejectedUnchanged(restored, () => restored.commitSelectionChoice(1, { tile: { row: 0, col: 1 } }))
    }
    const response = restored.commitSelectionChoice(0, { tile: { row: 0, col: 1 } })
    expect(response.ok, response.error).toBe(true)
    expect(response.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'confirm-next-player' } })
    expect(response.state.players[0]!.fields).toEqual([{ row: 0, col: 1, stacks: [] }])
    expect(response.state.players[0]!.resources.food).toBe(0)
    expect(response.state.players[0]!.minorHand).toEqual([])
    expect(response.state.events.filter(event => event.type === 'resource.paid' && event.sourceCardId === CARD_ID))
      .toEqual([expect.objectContaining({ resources: { food: 2 } })])
    expect(response.state.events.filter(event => event.type === 'farm.fieldPlowed'))
      .toEqual([expect.objectContaining({ sourceCardId: CARD_ID })])
    expect(response.state.log).toContainEqual(expect.objectContaining({
      key: 'log.cardEffectPay', params: expect.objectContaining({ cardId: CARD_ID, cost: { food: 2 } }),
    }))
    expect(response.scores![0]!.categories).toContainEqual(expect.objectContaining({ key: 'fields', quantity: 1, total: -1 }))
    expect(response.scores![0]!.total - score).toBe(1)
    if (playerCount === 1) {
      expect(response.state.events.filter(event => event.type === 'card.destroyed' && event.cardId === CARD_ID)).toHaveLength(1)
      expect(response.state.events.some(event => event.type === 'card.passed' && event.cardId === CARD_ID)).toBe(false)
      const step = restored.undoStep()
      expect(step.ok, step.error).toBe(true)
      expect(step.interaction).toMatchObject({ stateId: 'wait', sourceCard: CARD_ID, request: { kind: 'farm-select' } })
      expect(step.state.players[0]!.resources.food).toBe(0)
      expect(step.state.players[0]!.fields).toEqual([])
      expect(step.state.players[0]!.minorHand).toEqual([])
      assertUndoRestored(before, restored.undoAction())
      playMinor(restored)
      const retried = restored.commitSelectionChoice(0, { tile: { row: 0, col: 1 } })
      expect(retried.ok, retried.error).toBe(true)
      expect(retried.state.players[0]!.fields).toEqual([{ row: 0, col: 1, stacks: [] }])
      expect(retried.state.events.filter(event => event.type === 'card.destroyed' && event.cardId === CARD_ID)).toHaveLength(1)
    } else {
      expect(response.state.players[1]!.minorHand).toEqual(['__test_placeholder__', CARD_ID])
      expect(response.state.events.filter(event => event.type === 'card.passed' && event.cardId === CARD_ID))
        .toEqual([expect.objectContaining({ fromPlayerId: 'p1', toPlayerId: 'p2' })])
    }
  })

  it('removes the solo card once after its forced plow', () => {
    const session = make(1)
    expect(playMinor(session).interaction).toMatchObject({ stateId: 'wait', sourceCard: CARD_ID, request: { kind: 'farm-select' } })
    const response = session.commitSelectionChoice(0, { tile: { row: 0, col: 1 } })
    expect(response.ok, response.error).toBe(true)
    expect(response.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'confirm-next-player' } })
    expect(response.state.players[0]!.resources.food).toBe(0)
    expect(response.state.players[0]!.fields).toEqual([{ row: 0, col: 1, stacks: [] }])
    expect(response.state.players[0]!.minorHand).toEqual([])
    expect(response.state.events.filter(event => event.type === 'card.destroyed' && event.cardId === CARD_ID)).toHaveLength(1)
  })
})

describe('ae-negative-02-immediate', () => {
  const { setup, requireWait, play } = audit02Immediate
  describe('negative audit 02 immediate effects', () => {
    it('A002 N1: Shifting Cultivation rejects an occupied field then refunds one-field play on undo', () => {
        const session = setup('A002_ShiftingCultivation', state => { state.players[0]!.resources.food = 2 })
        const before = undoRuleSnapshot(session.getState())
        let response = play(session, 'A002_ShiftingCultivation')
        const interaction = requireWait(response)
        assert(interaction.request.kind === 'farm-select')
        assert(interaction.request.farm.farmType === 'plow')
        const tile = interaction.request.farm.selectableTiles[0]!
        assertRejectedUnchanged(session, () => session.commitSelectionChoice(0, { tile: response.state.players[0]!.roomTiles[0]! }))
        response = session.commitSelectionChoice(0, { tile })
        assert.equal(response.ok, true, response.error)
        assert.deepEqual(response.state.players[0]!.fields, [{ ...tile, stacks: [] }])
        assert.equal(response.state.players[0]!.resources.food, 0)
        assert(response.state.players[1]!.minorHand.includes('A002_ShiftingCultivation'))
        assertRejectedUnchanged(session, () => session.commitSelectionChoice(0, { tile }))
        assertUndoRestored(before, session.undoAction())
        session.dispose()
      })
  })
})
