import { expect } from 'vitest'
import type { GameSession, SessionResponse } from '../../game/authoritative-session'
import type { FarmTilePosition, GameState, PlayerState, Resource } from '../../../shared/contract/types'
import type { InitialStateOptions } from '../../../shared/session/state-bootstrap'
import { createIrrigationGame } from './irrigation-fixtures'
import { assertUndoRestored, undoRuleSnapshot } from './session-assertions'
import { forkSession } from './session-fixtures'
import { ok, waiting } from './single-card-session'
import { orderReactionsManually } from './trigger-select'

const openSessions: GameSession[] = []

export const disposeIrrigationSessions = (): void => openSessions.splice(0).forEach(session => session.dispose())

const track = (session: GameSession): GameSession => {
  openSessions.push(session)
  return session
}

export const irrigationGame = (
  configure: (state: GameState, player: PlayerState) => void, options: InitialStateOptions = {},
): GameSession => track(createIrrigationGame(configure, options))

export const manualOrderGame: typeof irrigationGame = (configure, options) => irrigationGame((state, player) => {
  orderReactionsManually(state)
  configure(state, player)
}, options)

export const restored = (session: GameSession): GameSession => track(forkSession(session))

export const at = (row: number, col: number): FarmTilePosition => ({ row, col })
export const tree = (row: number, col: number, wood = 1) => ({ row, col, wood })
export const farmer = (session: GameSession, seat = 0): PlayerState => session.state.players[seat]!
export const treeLevels = (session: GameSession, seat = 0): number[] => farmer(session, seat).fruitTrees!.map(({ wood }) => wood)

export const changedGoods = (session: GameSession, seat = 0) => {
  const before = { ...farmer(session, seat).resources }
  return () => Object.fromEntries(Object.entries(farmer(session, seat).resources).flatMap(([key, amount]) => {
    const change = amount - (before[key as keyof Resource] ?? 0)
    return change === 0 ? [] : [[key, change]]
  }))
}

export const goodsFrom = (session: GameSession, cardId: string): Partial<Resource>[] => session.state.events.flatMap(event =>
  event.type === 'resource.moved' && event.sourceCardId === cardId ? [event.resources] : [])

export const exchangesBy = (session: GameSession, cardId: string): [Partial<Resource>, Partial<Resource>][] => session.state.events.flatMap(
  (event): [Partial<Resource>, Partial<Resource>][] =>
    event.type === 'resource.exchanged' && event.exchangeSource === cardId ? [[event.paid, event.gained]] : [])

export const workOn = (state: GameState, seat: number, ...spaceIds: string[]): void => {
  const player = state.players[seat]!
  spaceIds.forEach((spaceId, index) => {
    state.actionSpaces.find(({ id }) => id === spaceId)!.takenBy = [{ playerId: player.id, workerId: player.workers[index]!.id }]
  })
}

export const buildCanals = (session: GameSession, edges: string[], seat = 0): SessionResponse => {
  expect(waiting(ok(session.takeAction(seat, 'irrigation'))).request).toMatchObject({ kind: 'farm-select', farm: { farmType: 'canal' } })
  return ok(session.commitSelectionChoice(seat, { edges }))
}

export const offeredTiles = (response: SessionResponse): FarmTilePosition[] => {
  const { request } = waiting(response)
  if (request.kind !== 'selection' || request.selection.kind !== 'farm-position') throw new Error(JSON.stringify(request))
  return request.selection.selectablePositions
}

export const pickTiles = (session: GameSession, positions: FarmTilePosition[], seat = 0): SessionResponse =>
  ok(session.commitSelectionChoice(seat, { positions }))

export const cutTrees = (session: GameSession, positions: FarmTilePosition[], seat = 0): SessionResponse => {
  const response = ok(session.takeAnytimeAction(seat, 'cut-fruit-trees'))
  return response.interaction.stateId === 'wait' && response.interaction.request.kind === 'selection' ? pickTiles(session, positions, seat) : response
}

export const expectOffer = (response: SessionResponse, cardId: string): void => {
  const { request } = waiting(ok(response))
  expect(request.kind).toBe('choice')
  expect([...new Set(request.options?.map(({ value, sourceCard }) => sourceCard ?? value))]).toEqual([cardId, '__skip__'])
}

export const follow = (session: GameSession, response: SessionResponse, ...wanted: string[]): SessionResponse =>
  wanted.reduce((current, part) => {
    const { request, playerIndex } = waiting(ok(current))
    const option = request.options?.find(entry => !entry.disabled && JSON.stringify(entry).includes(part))
    expect(option, `${part} in ${JSON.stringify(request)}`).toBeDefined()
    return ok(session.resolveChoice(playerIndex, option!.value))
  }, response)

export const expectTurnEnd = (response: SessionResponse): void => {
  expect(ok(response).interaction).toMatchObject({ stateId: 'wait', request: { kind: 'confirm-next-player' } })
}

const reactions = (response: SessionResponse) => {
  const { request } = waiting(ok(response))
  expect(request.kind, JSON.stringify(request)).toBe('select-trigger')
  return request.options ?? []
}

export const expectReactions = (response: SessionResponse, cardIds: string[]): void => {
  const sources = reactions(response).flatMap(({ value, sourceCard }) => value === '__pass__' ? [] : [sourceCard])
  expect(sources.toSorted()).toEqual(cardIds.toSorted())
}

export const react = (session: GameSession, response: SessionResponse, cardId: string): SessionResponse => {
  const option = reactions(response).find(({ sourceCard, disabled }) => sourceCard === cardId && !disabled)
  expect(option, cardId).toBeDefined()
  return ok(session.resolveChoice(waiting(response).playerIndex, option!.value))
}

export const expectSameAfterUndoAndRestore = (
  session: GameSession, start: () => SessionResponse, finish: (session: GameSession, offered: SessionResponse) => void,
): void => {
  const before = undoRuleSnapshot(session.getState())
  const pending = ok(start())
  const copy = restored(session)
  finish(copy, copy.getState())
  finish(session, pending)
  assertUndoRestored(before, session.undoAction())
}

export const startNextRound = (session: GameSession): SessionResponse => {
  let response = ok(session.performRoundEnd())
  while (response.interaction.stateId === 'wait' && response.interaction.request.kind === 'heating') {
    const { playerIndex, request } = response.interaction
    response = ok(session.resolveChoice(playerIndex, 'confirm', { fuelUsed: request.required, selections: [] }))
  }
  return response
}

export const emptyHand = (session: GameSession, hand: 'minorHand' | 'occupationHand'): GameSession => {
  farmer(session)[hand] = []
  session.loadState(session.state)
  return session
}

export const canPlayFromHand = (session: GameSession, cardId: string): boolean =>
  JSON.stringify(ok(session.takeAction(0, 'meeting-place')).interaction).includes(cardId)
