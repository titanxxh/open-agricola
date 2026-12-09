import { describe, expect, it } from 'vitest'
import { createOpeningSession, createWorkSession } from './_helpers/session-fixtures'
import { firstDraftPick } from '../../shared/draft/__tests__/draft-fixtures'
import { draftSeatProgress } from '../../shared/projections/draft-progress'
import type { GameSession } from '../game/authoritative-session'

const draftToEnd = (session: GameSession) => {
  const leftovers: Record<string, string[]> = {}
  for (let step = 0; step < 40 && session.getState().state.phase === 'draft'; step++) {
    const draft = session.getState().state.draft!
    for (const playerId of draft.seatOrder) {
      const progress = draftSeatProgress(draft, playerId)
      if (progress.kind !== 'selecting') continue
      const pick = firstDraftPick(draft, playerId)
      if (progress.round === progress.totalRounds) {
        leftovers[playerId] = [
          ...progress.pool.occ.filter(id => id !== pick.occCardId),
          ...progress.pool.minor.filter(id => id !== pick.minorCardId),
        ]
      }
      expect(session.submitDraftPick(playerId, pick).ok).toBe(true)
      break
    }
  }
  expect(session.getState().state.phase).not.toBe('draft')
  return leftovers
}

describe('PlayerStats draft tracking', () => {
  it('records the cards left in each final packet as that player\'s draft discards', () => {
    const session = createOpeningSession({ seed: 123456,
      options: { playerCount: 2, draftMode: 'simultaneous', draftPoolSize: 8 },
      expected: { phase: 'draft', roundPhase: 'work', interaction: { stateId: 'idle' } },
    })
    const leftovers = draftToEnd(session)
    for (const player of session.getState().state.players) {
      expect(leftovers[player.id]).toHaveLength(2)
      expect([...player.stats.draftDiscarded].sort()).toEqual([...leftovers[player.id]!].sort())
      expect(player.stats.draftDiscarded.some(id => player.occupationHand.includes(id) || player.minorHand.includes(id))).toBe(false)
      expect(player.occupationHand).toHaveLength(7)
      expect(player.minorHand).toHaveLength(7)
    }
  })

  it('shows draft discards only to their owner until game over', () => {
    const session = createOpeningSession({ seed: 123456,
      options: { playerCount: 2, draftMode: 'simultaneous', draftPoolSize: 8 },
      expected: { phase: 'draft', roundPhase: 'work', interaction: { stateId: 'idle' } },
    })
    const leftovers = draftToEnd(session)
    const response = session.getState()
    expect(response.state.phase).toBe('playing')
    const viewers = [[], ...response.state.players.map(player => [player.id])]

    for (const viewer of viewers) {
      const payload = session.buildSyncPayload(response, viewer)
      const wire = JSON.stringify(payload)
      expect(payload.scores).toEqual(response.scores)
      for (const player of payload.state.players) {
        const discarded = leftovers[player.id]!
        expect(discarded).toHaveLength(2)
        if (viewer.includes(player.id)) {
          expect(player.stats.draftDiscarded).toEqual(discarded)
        } else {
          for (const id of discarded) {
            const visible = wire.includes(JSON.stringify(id))
            expect(visible, `${viewer[0] ?? 'spectator'} can see ${player.id}'s discard ${id}`).toBe(false)
          }
        }
      }
    }

    for (const player of session.state.players) {
      expect(player.stats.draftDiscarded).toEqual(leftovers[player.id])
    }
    session.state.gameOver = true
    const finished = session.getState()
    for (const viewer of viewers) {
      const payload = session.buildSyncPayload(finished, viewer)
      expect(payload.scores).toEqual(finished.scores)
      for (const player of payload.state.players) {
        expect(player.stats.draftDiscarded).toEqual(leftovers[player.id])
      }
    }
    session.dispose()
  })

  it('discards nothing when the pool size equals the number of draft rounds', () => {
    const session = createOpeningSession({ seed: 123456,
      options: { playerCount: 2, draftMode: 'simultaneous', draftPoolSize: 7 },
      expected: { phase: 'draft', roundPhase: 'work', interaction: { stateId: 'idle' } },
    })
    draftToEnd(session)
    for (const player of session.getState().state.players) expect(player.stats.draftDiscarded).toEqual([])
  })

  it('records each pick with draftTurn for occ + minor', () => {
    const session = createOpeningSession({ seed: 123456,
      options: { playerCount: 2, draftMode: 'simultaneous', draftPoolSize: 7 },
      expected: { phase: 'draft', roundPhase: 'work', interaction: { stateId: 'idle' } },
    })
    const draft = session.getState().state.draft!
    const p1Pick = firstDraftPick(draft, 'p1')
    const p2Pick = firstDraftPick(draft, 'p2')

    let resp = session.submitDraftPick('p1', p1Pick)
    expect(resp.ok).toBe(true)
    resp = session.submitDraftPick('p2', p2Pick)
    expect(resp.ok).toBe(true)

    const after = session.getState().state.players[0]!
    expect(after.stats.draftHistory.length).toBe(2)
    expect(after.stats.draftHistory).toEqual(
      expect.arrayContaining([
        { cardId: p1Pick.occCardId, draftTurn: 1 },
        { cardId: p1Pick.minorCardId, draftTurn: 1 },
      ]),
    )

    const p2 = session.getState().state.players[1]!
    expect(p2.stats.draftHistory).toEqual(
      expect.arrayContaining([
        { cardId: p2Pick.occCardId, draftTurn: 1 },
        { cardId: p2Pick.minorCardId, draftTurn: 1 },
      ]),
    )
  })

  it('recordDraftPlayed sets playedTurn on the original draft entry when occupation is played', async () => {
    const { recordDraftPick, recordDraftPlayed } = await import('../../shared/session/stats')
    const session = createWorkSession()
    const player = session.state.players[0]
    recordDraftPick(player, 'A29', 1)
    recordDraftPlayed(player, 'A29', 5)
    expect(player.stats.draftHistory[0]!.playedTurn).toBe(5)
    session.dispose()
  })
})
