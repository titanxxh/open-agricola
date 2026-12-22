import { afterEach, describe, expect, it } from 'vitest'
import { GameSession } from '../game/authoritative-session'
import type { GameState } from '../../shared/contract/types'
import type { InitialStateOptions } from '../../shared/session/state-bootstrap'
import { rehydrateState, serializeSessionSnapshot } from '../../shared/session/serialization'
import { implementedMinorImprovementCards, implementedOccupationCards } from '../../shared/cards/catalog'
import { exposedRevisedDeckIds } from '../../shared/contract/fgh-decks'
import { createOpeningSession } from './_helpers/session-fixtures'

const PLAYING = { phase: 'playing', roundPhase: 'work', interaction: { stateId: 'idle' } } as const
const deckById = new Map([...implementedOccupationCards, ...implementedMinorImprovementCards].map(card => [card.id, card.deck]))
const dealtDecks = (state: GameState) => new Set([
  ...state.players.flatMap(player => [...player.occupationHand, ...player.minorHand]),
  ...state.ordinaryCardDecks.occupation,
  ...state.ordinaryCardDecks.minor,
].map(id => deckById.get(id)))

const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const open = (options: InitialStateOptions) => {
  const session = createOpeningSession({ seed: 2327, options: { playerCount: 2, ...options }, expected: PLAYING })
  sessions.push(session)
  return session
}

const restore = (session: GameSession) => {
  const saved = session.withCtx(() => serializeSessionSnapshot(session.state, session))
  const restored = new GameSession(rehydrateState(JSON.parse(JSON.stringify(saved))))
  sessions.push(restored)
  return restored
}

describe('revised deck choice in a two-player session', () => {
  it('deals hands and the deck only from the chosen decks and keeps the choice through a restore', () => {
    const session = open({ deckIds: ['b', 'A'] })
    const before = session.getState().state
    expect(before.deckIds).toEqual(['A', 'B'])
    expect(dealtDecks(before)).toEqual(new Set(['A', 'B']))
    for (const player of before.players) {
      expect(player.occupationHand).toHaveLength(7)
      expect(player.minorHand).toHaveLength(7)
    }

    const restored = restore(session)
    const after = restored.getState().state
    expect(after.deckIds).toEqual(['A', 'B'])
    expect(after.players.map(player => player.occupationHand)).toEqual(before.players.map(player => player.occupationHand))
    expect(after.ordinaryCardDecks).toEqual(before.ordinaryCardDecks)
    const response = restored.takeAction(0, 'day-laborer')
    expect(response.ok, response.error).toBe(true)
    expect(response.state.deckIds).toEqual(['A', 'B'])
  })

  it('leaves a default game without a deck choice, before and after a restore', () => {
    const session = open({ deckIds: exposedRevisedDeckIds() })
    const before = session.getState().state
    expect(before).not.toHaveProperty('deckIds')
    expect(dealtDecks(before)).toEqual(new Set(exposedRevisedDeckIds()))

    const restored = restore(session)
    expect(restored.getState().state).not.toHaveProperty('deckIds')
    const response = restored.takeAction(0, 'day-laborer')
    expect(response.ok, response.error).toBe(true)
    expect(response.state).not.toHaveProperty('deckIds')
  })
})
