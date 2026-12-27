import { describe, expect, it, beforeEach } from 'vitest'
import { GameSession } from '../game/authoritative-session'
import { confirmNextPlayer } from './_helpers/pending-confirms'
import { stabilizeRandomHands } from './_helpers/stabilize-random-hands'

describe('undo history on player switch', () => {
  let session: GameSession

  beforeEach(() => {
    session = new GameSession(42, undefined, { deckIds: ['A', 'B', 'C', 'D', 'E'] })
    stabilizeRandomHands(session.state.players)
  })

  it('should have undo history after taking an action', () => {
    const takeResult = session.takeAction(0, 'forest')
    expect(takeResult.ok).toBe(true)
    expect(takeResult.historyLength).toBeGreaterThan(0)
    expect(takeResult.hasActionStartSnapshot).toBe(true)
  })

  it('should clear undo history when switching players', () => {
    const takeResult = session.takeAction(0, 'forest')
    expect(takeResult.ok).toBe(true)
    expect(takeResult.historyLength).toBeGreaterThan(0)

    const confirmResult = confirmNextPlayer(session)
    expect(confirmResult.ok).toBe(true)
    
    expect(confirmResult.historyLength).toBe(0)
    expect(confirmResult.hasActionStartSnapshot).toBe(false)
  })

  it('should not allow undo after player switch', () => {
    session.takeAction(0, 'forest')
    
    confirmNextPlayer(session)
    
    const undoResult = session.undoStep()
    expect(undoResult.ok).toBe(false)
    expect(undoResult.error).toBe('no history to undo')
  })

  it('should not allow undoAction after player switch', () => {
    session.takeAction(0, 'forest')
    
    confirmNextPlayer(session)
    
    const undoActionResult = session.undoAction()
    expect(undoActionResult.ok).toBe(false)
    expect(undoActionResult.error).toBe('no action snapshot')
  })

  it('should allow new player to build their own undo history', () => {
    session.takeAction(0, 'forest')
    confirmNextPlayer(session)
    
    const resp = session.getState()
    expect(resp.state.currentPlayerIndex).toBe(1)
    
    const takeResult = session.takeAction(1, 'clay-pit')
    expect(takeResult.ok).toBe(true)
    expect(takeResult.historyLength).toBeGreaterThan(0)
    
    const undoResult = session.undoStep()
    expect(undoResult.ok).toBe(true)
  })
})
