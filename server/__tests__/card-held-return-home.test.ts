import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession } from '../game/authoritative-session'
import type { GameState } from '../../shared/contract/types'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { holdWorkerOnCard, getWorkerHeldOnCard } from '../../shared/cards/helpers/card-held-workers'
import { createWorkSession } from './_helpers/session-fixtures'

const sessions: GameSession[] = []

const createRoundEndSession = (configure: (state: GameState) => void) => {
  const session = createWorkSession({
    configure: state => {
      configure(state)
      state.players.forEach(player => markAllWorkersUsed(state, player))
    },
  })
  sessions.push(session)
  return session
}

describe('GameSession return-home releases card-held workers', () => {
  afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

  it('clears every heldWorkerId on every player when return-home runs', () => {
    const session = createRoundEndSession(state => {
      holdWorkerOnCard(state.players[0]!, 'C022_BasketChair', '1')
      holdWorkerOnCard(state.players[1]!, 'X_OtherCard', '2')
    })
    const before = session.getState().state
    expect(getWorkerHeldOnCard(before.players[0]!, 'C022_BasketChair')).toBe('1')
    expect(getWorkerHeldOnCard(before.players[1]!, 'X_OtherCard')).toBe('2')
    const roundBefore = before.round

    const resp = session.performRoundEnd()

    expect(resp.ok, resp.error).toBe(true)
    expect(resp.state.round).toBe(roundBefore + 1)
    expect(getWorkerHeldOnCard(resp.state.players[0]!, 'C022_BasketChair')).toBeUndefined()
    expect(getWorkerHeldOnCard(resp.state.players[1]!, 'X_OtherCard')).toBeUndefined()
  })

  it('does not remove other extraData keys when releasing heldWorkerId', () => {
    const session = createRoundEndSession(state => {
      const player = state.players[0]!
      holdWorkerOnCard(player, 'C022_BasketChair', '1')
      const cs = player.cardStates['C022_BasketChair']!
      cs.extraData = { ...(cs.extraData ?? {}), someCounter: 42 }
    })

    const resp = session.performRoundEnd()

    expect(resp.ok, resp.error).toBe(true)
    expect(getWorkerHeldOnCard(resp.state.players[0]!, 'C022_BasketChair')).toBeUndefined()
    expect(resp.state.players[0]!.cardStates['C022_BasketChair']?.extraData?.['someCounter']).toBe(42)
  })

  it('publishes the workers left to place to every viewer, without the one held on a card', () => {
    const session = createWorkSession({
      configure: state => holdWorkerOnCard(state.players[1]!, 'C022_BasketChair', '1'),
    })
    sessions.push(session)
    const published = (viewers: string[]) => session.buildSyncPayload(session.getState(), viewers).state.players
      .map(player => player.playerPanelSummary.workers)
    const [first, second] = session.getState().state.players

    expect(published([first!.id])).toEqual([{ available: 2 }, { available: 1 }])
    const placed = session.takeAction(0, 'forest')
    expect(placed.ok, placed.error).toBe(true)
    expect(published([first!.id])).toEqual([{ available: 1 }, { available: 1 }])
    expect(published([second!.id])).toEqual([{ available: 1 }, { available: 1 }])
  })
})
