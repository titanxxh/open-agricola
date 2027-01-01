import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import type { InitialStateOptions } from '../../shared/session/state-bootstrap'
import { createIrrigationGame, irrigationVariants, ownMill, playFromHand } from './_helpers/irrigation-fixtures'
import { forkSession } from './_helpers/session-fixtures'

const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const EEL_TRAPS = 'W131_EelTraps'
const REALIGNMENT = 'W111_CanalRealignment'
const first = (session: GameSession) => session.state.players[0]!
const holding = (cardId: string, options: InitialStateOptions, configure: (player: PlayerState, state: GameState) => void) => {
  const session = createIrrigationGame((state, player) => {
    player.minorHand = [cardId]
    configure(player, state)
  }, options)
  sessions.push(session)
  return session
}
const canalStep = (response: SessionResponse) => {
  if (response.interaction.stateId !== 'wait' || response.interaction.request.kind !== 'farm-select'
    || response.interaction.request.farm.farmType !== 'canal') throw new Error(JSON.stringify(response.interaction))
  return { ...response.interaction.request.farm, promptKey: response.interaction.promptKey }
}
const pick = (session: GameSession, ...edges: string[]) => session.commitSelectionChoice(0, { edges })
const accept = (session: GameSession, response: SessionResponse) => {
  if (response.interaction.stateId !== 'wait' || response.interaction.request.kind !== 'choice') return response
  return session.resolveChoice(0, response.interaction.request.options.find(({ value }) => value !== '__skip__')!.value)
}
const play = (session: GameSession, cardId: string) => accept(session, playFromHand(session, cardId))
const reject = (session: GameSession, error: string, ...edges: string[]) => {
  const before = structuredClone(first(session))
  const response = pick(session, ...edges)
  expect(response).toMatchObject({ ok: false, error })
  expect(first(session)).toEqual(before)
}
const line = ['H-1-4', 'H-1-3', 'H-1-2']

describe.each(irrigationVariants)('canals that cards take away: %s', (_name, options) => {
  it('W131_EelTraps pays 3 food for each canal it returns and passes on', () => {
    const session = holding(EEL_TRAPS, options, (player) => { player.canals = [...line] })
    const asked = play(session, EEL_TRAPS)
    expect(canalStep(asked)).toMatchObject({ step: 'remove', selectableEdges: line, maxSelections: 3, promptKey: 'ui.interactionCanalRemoveSelect' })
    const food = first(session).resources.food
    expect(pick(session, 'H-1-3', 'H-1-2')).toMatchObject({ ok: true })
    expect(first(session).canals).toEqual(['H-1-4'])
    expect(first(session).resources.food).toBe(food + 6)
    expect(session.state.players[1]!.minorHand).toContain(EEL_TRAPS)
    expect(first(session).minorPlayed).not.toContain(EEL_TRAPS)
  })

  it('W131_EelTraps may take every canal, and keeps the rest connected', () => {
    const session = holding(EEL_TRAPS, options, (player) => { player.canals = [...line] })
    play(session, EEL_TRAPS)
    reject(session, 'CANAL_NOT_CONNECTED', 'H-1-4')
    reject(session, 'CANAL_NOT_CONNECTED', 'H-1-3')
    reject(session, 'INVALID_EDGE', 'V-0-4')
    reject(session, 'NO_SELECTION')
    const food = first(session).resources.food
    expect(pick(session, ...line)).toMatchObject({ ok: true })
    expect(first(session).canals).toEqual([])
    expect(first(session).resources.food).toBe(food + 9)
  })

  it('W131_EelTraps leaves water at every mill', () => {
    const session = holding(EEL_TRAPS, options, (player, state) => {
      player.canals = ['H-1-4', 'H-1-3', 'V-0-4']
      ownMill(state, 0, 'Pug', 'clay-pit', { tile: { row: 1, col: 3 } })
    })
    play(session, EEL_TRAPS)
    reject(session, 'MILL_WITHOUT_WATER', 'H-1-3')
  })

  it('W131_EelTraps asks nothing when no canal can leave', () => {
    const none = holding(EEL_TRAPS, options, (player) => { player.canals = [] })
    const food = first(none).resources.food
    expect(playFromHand(none, EEL_TRAPS).interaction).not.toMatchObject({ request: { kind: 'farm-select' } })
    expect(first(none).resources.food).toBe(food)
    const needed = holding(EEL_TRAPS, options, (player, state) => {
      player.canals = ['H-1-4', 'H-1-3']
      ownMill(state, 0, 'Pug', 'clay-pit', { tile: { row: 1, col: 3 } })
    })
    expect(playFromHand(needed, EEL_TRAPS).interaction).not.toMatchObject({ request: { kind: 'farm-select' } })
    expect(first(needed).canals).toEqual(['H-1-4', 'H-1-3'])
  })

  it('W131_EelTraps may be declined', () => {
    const session = holding(EEL_TRAPS, options, (player) => { player.canals = [...line] })
    playFromHand(session, EEL_TRAPS)
    const food = first(session).resources.food
    expect(session.resolveChoice(0, '__skip__')).toMatchObject({ ok: true })
    expect(first(session)).toMatchObject({ canals: line, resources: { food } })
  })

  it('W111_CanalRealignment removes canals and lays the same number again', () => {
    const session = holding(REALIGNMENT, options, (player) => { player.canals = [...line] })
    expect(canalStep(play(session, REALIGNMENT))).toMatchObject({ step: 'remove', maxSelections: 3 })
    const food = first(session).resources.food
    const asked = pick(session, 'H-1-3', 'H-1-2')
    expect(first(session).canals).toEqual(line)
    const replace = canalStep(asked)
    expect(replace).toMatchObject({
      step: 'replace', minSelections: 2, maxSelections: 2, removedEdges: ['H-1-3', 'H-1-2'], promptKey: 'ui.interactionCanalReplaceSelect',
    })
    expect(replace.selectableEdges).toEqual(expect.arrayContaining(['H-1-3', 'V-0-4', 'V-1-4']))
    expect(replace.selectableEdges).not.toContain('H-1-4')
    reject(session, 'INVALID_EDGE', 'V-0-4')
    reject(session, 'TOO_MANY_CANALS', 'V-0-4', 'V-1-4', 'H-1-3')
    reject(session, 'CANAL_NOT_CONNECTED', 'V-0-4', 'H-1-1')
    expect(pick(session, 'V-0-4', 'V-1-4')).toMatchObject({ ok: true })
    expect(first(session).canals).toEqual(['H-1-4', 'V-0-4', 'V-1-4'])
    expect(first(session).resources.food).toBe(food)
    expect(session.state.players[1]!.minorHand).toContain(REALIGNMENT)
  })

  it('W111_CanalRealignment moves at most six canals', () => {
    const canals = ['H-1-4', 'H-1-3', 'H-1-2', 'H-1-1', 'H-1-0', 'H-0-4', 'H-0-3']
    const session = holding(REALIGNMENT, options, (player) => { player.canals = canals })
    expect(canalStep(play(session, REALIGNMENT)).maxSelections).toBe(6)
    reject(session, 'TOO_MANY_CANALS', ...canals)
  })

  it('W111_CanalRealignment lets a mill dry out only between the two steps', () => {
    const session = holding(REALIGNMENT, options, (player, state) => {
      player.canals = ['H-1-4', 'H-1-3']
      ownMill(state, 0, 'Pug', 'clay-pit', { tile: { row: 1, col: 3 } })
    })
    play(session, REALIGNMENT)
    expect(canalStep(pick(session, 'H-1-3')).step).toBe('replace')
    reject(session, 'MILL_WITHOUT_WATER', 'V-0-4')
    expect(pick(session, 'V-1-4')).toMatchObject({ ok: true })
    expect(first(session).canals).toEqual(['H-1-4', 'V-1-4'])
  })

  it('W111_CanalRealignment continues after a restore and can be undone', () => {
    const session = holding(REALIGNMENT, options, (player) => { player.canals = [...line] })
    play(session, REALIGNMENT)
    pick(session, 'H-1-2')
    const restored = forkSession(session)
    sessions.push(restored)
    expect(pick(restored, 'V-1-4')).toMatchObject({ ok: true })
    expect(first(restored).canals).toEqual(['H-1-4', 'H-1-3', 'V-1-4'])
    expect(restored.undoAction(0)).toMatchObject({ ok: true })
    expect(first(restored).canals).toEqual(line)
    expect(first(restored).minorHand).toContain(REALIGNMENT)
    expect(session.undoStep(0)).toMatchObject({ ok: true })
    expect(first(session).canals).toEqual(line)
  })
})
