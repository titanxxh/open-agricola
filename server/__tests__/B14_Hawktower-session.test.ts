import { describe, expect, it, afterEach, onTestFinished } from 'vitest'
import { GameSession, type SessionResponse } from '../game/authoritative-session'
import type { PlayerState } from '../../shared/contract/types'
import { getAllTilePositions } from '../../shared/domain/farm'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { rehydrateState, serializeSessionSnapshot } from '../../shared/session/serialization'
import { createWorkSession } from './_helpers/session-fixtures'
import { B014_Hawktower } from '../../shared/cards/B/B014_Hawktower'
import { meetsCardPrerequisites } from '../../shared/cards/helpers/prerequisites'
import assert from 'node:assert/strict'
import { assertRejectedUnchanged } from './_helpers/negative-rule-audit'
import * as audit18Future from './_helpers/audit/ae-negative-18-future'

const CARD_ID = 'B014_Hawktower'

const dueSession = (houseType: 'wood' | 'clay' | 'stone', configure?: (player: PlayerState) => void) => {
  const session = createWorkSession({ seed: 42, options: { playerCount: 2 }, configure(state) {
    state.round = 11
    for (const player of state.players) {
      markAllWorkersUsed(state, player)
      player.resources.food = 20
    }
    const player = state.players[0]!
    player.houseType = houseType
    player.minorPlayed = [CARD_ID]
    configure?.(player)
    state.futureMeeples = [{ id: 'hawktower-room', cardId: CARD_ID, playerId: player.id,
      round: 12, actionId: null, resources: {}, roomType: 'stone' }]
  } })
  onTestFinished(() => session.dispose())
  return session
}

const restore = (session: GameSession) => {
  const restored = new GameSession(rehydrateState(JSON.parse(JSON.stringify(serializeSessionSnapshot(session.state, session)))))
  onTestFinished(() => restored.dispose())
  return restored
}

const acceptRoom = (session: GameSession, response: SessionResponse) => {
  if (response.interaction.stateId !== 'wait') throw new Error('Hawktower offer missing')
  const { request } = response.interaction
  expect(request.kind).toBe('choice')
  if (request.kind !== 'choice') return response
  expect(request.options.map(option => option.labelKey)).toEqual(['actions.construct.name', 'ui.interactionOptionalSkip'])
  return session.resolveChoice(0, request.options[0]!.value)
}

describe('B14 Hawktower — session', () => {
  it('lets a stone-house owner choose where to build the free room at the start of round 12', () => {
    const session = dueSession('stone')
    const offer = session.performRoundEnd()
    expect(offer.state.round).toBe(12)
    expect(offer.state.players[0]!.rooms).toBe(2)
    expect(offer.interaction.stateId === 'wait' && offer.interaction.sourceCard).toBe(CARD_ID)
    const picking = acceptRoom(session, offer)
    if (picking.interaction.stateId !== 'wait' || picking.interaction.request.kind !== 'farm-select') throw new Error('Room selection missing')
    expect(picking.interaction.request.farm).toMatchObject({ farmType: 'room', maxSelections: 1 })
    const before = { ...picking.state.players[0]!.resources }
    const built = session.commitSelectionChoice(0, { rooms: [{ row: 1, col: 1 }] })
    expect(built.ok, built.error).toBe(true)
    expect(built.state.players[0]!.roomTiles).toContainEqual({ row: 1, col: 1 })
    expect(built.state.players[0]!.rooms).toBe(3)
    expect(built.state.players[0]!.resources).toEqual(before)
    expect(built.state.futureMeeples).toEqual([])
    expect(built.state.roundPhase).toBe('work')
  })

  it('lets the owner decline and discards the room', () => {
    const session = dueSession('stone')
    session.performRoundEnd()
    const declined = session.resolveChoice(0, '__skip__')
    expect(declined.ok, declined.error).toBe(true)
    expect(declined.state.players[0]!.rooms).toBe(2)
    expect(declined.state.futureMeeples).toEqual([])
    expect(declined.state.roundPhase).toBe('work')
  })

  it('keeps the offer after the session is restored', () => {
    const offered = dueSession('stone')
    offered.performRoundEnd()
    const session = restore(offered)
    acceptRoom(session, session.getState())
    const built = session.commitSelectionChoice(0, { rooms: [{ row: 0, col: 0 }] })
    expect(built.ok, built.error).toBe(true)
    expect(built.state.players[0]!.rooms).toBe(3)
  })

  it('keeps the scheduled room when the card has left play', () => {
    const session = dueSession('stone', player => { player.minorPlayed = [] })
    acceptRoom(session, session.performRoundEnd())
    const built = session.commitSelectionChoice(0, { rooms: [{ row: 1, col: 1 }] })
    expect(built.ok, built.error).toBe(true)
    expect(built.state.players[0]!.rooms).toBe(3)
  })

  it.each(['wood', 'clay'] as const)('discards the room without a prompt in a %s house', houseType => {
    const response = dueSession(houseType).performRoundEnd()
    expect(response.state.round).toBe(12)
    expect(response.interaction.stateId === 'wait' && response.interaction.sourceCard).not.toBe(CARD_ID)
    expect(response.state.players[0]!.rooms).toBe(2)
    expect(response.state.futureMeeples).toEqual([])
  })

  it('discards the room without a prompt when no farmyard space is free', () => {
    const response = dueSession('stone', player => {
      player.fields = getAllTilePositions().filter(tile => !player.roomTiles.some(room => room.row === tile.row && room.col === tile.col))
        .map(tile => ({ ...tile, stacks: [] }))
    }).performRoundEnd()
    expect(response.interaction.stateId === 'wait' && response.interaction.sourceCard).not.toBe(CARD_ID)
    expect(response.state.players[0]!.rooms).toBe(2)
    expect(response.state.futureMeeples).toEqual([])
  })

  describe('prerequisite "Play in Round 7 or Before"', () => {
    it('blocks when round > 7', () => {
      const session = new GameSession(42)
      const state = session.getState().state
      state.round = 8
      const player = state.players[0]!
      expect(session.withCtx(() => meetsCardPrerequisites(player, B014_Hawktower, state.round, state))).toBe(false)
    })

    it('allows when round <= 7', () => {
      const session = new GameSession(42)
      const state = session.getState().state
      state.round = 7
      const player = state.players[0]!
      expect(session.withCtx(() => meetsCardPrerequisites(player, B014_Hawktower, state.round, state))).toBe(true)
    })
  })
})

describe('ae-negative-18-future', () => {
  const { CARD, sessions, save, ok, setup, menu, buy, reach } = audit18Future
  afterEach(()=>sessions.splice(0).forEach(s=>s.dispose()))
  it('B014 N1 real round seven purchase queues stone room twelve and round eight refuses without payment',()=>{const s=setup(),{pending,r}=buy(s);assert.ok(r.state.players[0]!.minorPlayed.includes(CARD));assert.equal(r.state.players[0]!.rooms,2);const late=setup(8),blocked=menu(late);assertRejectedUnchanged(late,()=>late.resolveChoice(0,CARD));const alternative=ok(late.resolveChoice(0,'A030_BakingSheet'));assert.equal(alternative.state.players[0]!.resources.clay,2);assert.equal(alternative.state.futureMeeples.filter(e=>e.cardId===CARD).length,0);save('B014-N1',{pending,r,blocked,alternative})})
  it('B014 N2 real purchase and natural rounds seven through twelve grant one stone room without construction payment',()=>{const s=setup(7,'stone');buy(s);const eleven=JSON.parse(JSON.stringify(reach(s,11)));assert.equal(eleven.state.players[0].rooms,2);const r=reach(s,12);assert.equal(r.state.players[0]!.rooms,3);assert.equal(r.state.players[0]!.roomTiles.length,3);assert.equal(r.state.players[0]!.resources.stone,0);assert.equal(r.state.futureMeeples.filter(e=>e.cardId===CARD).length,0);save('B014-N2',{eleven,r})})
  it('B014 N3 wood and clay houses naturally discard scheduled room at twelve and never construct early',()=>{for(const type of['wood','clay']as const){const s=setup(7,type);buy(s);const eleven=JSON.parse(JSON.stringify(reach(s,11))),r=reach(s,12);assert.equal(eleven.state.players[0].rooms,2);assert.equal(r.state.players[0]!.rooms,2);assert.equal(r.state.futureMeeples.filter(e=>e.cardId===CARD).length,0);save(`B014-N3-${type}`,{eleven,r})}})
  it('B014 N4 full stone farm naturally consumes scheduled token without overlapping field or adding room',()=>{const s=setup(7,'stone',true);buy(s);const r=reach(s,12);assert.equal(r.state.players[0]!.rooms,2);assert.equal(r.state.players[0]!.fields.length,13);assert.equal(r.state.futureMeeples.filter(e=>e.cardId===CARD).length,0);save('B014-N4',r)})
})
