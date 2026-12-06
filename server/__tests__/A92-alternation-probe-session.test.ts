import { describe, expect, it } from 'vitest'
import { GameSession } from '../game/authoritative-session'
import { setActiveWorkerCount, setWorkersAtHome, workersAvailable, newbornCount } from '../../shared/domain/player'
import { releaseWorkerFromBoard } from '../../shared/domain/space'
import { nextSeatedPlayerIdx } from '../../shared/session/phases/round'
import { hasPendingExtraTurn } from '../../shared/cards/card-effects'
import '../../shared/cards/A/A092_AdoptiveParents'

const A92 = 'A092_AdoptiveParents'

const placeholderHands = (state: { players: { minorHand: string[]; occupationHand: string[] }[] }) => {
  for (const p of state.players) {
    p.minorHand = ['__test_placeholder__']
    p.occupationHand = ['__test_placeholder__']
  }
}

describe('A92 alternation probe (session)', () => {
  it('probe A: promoting a space-occupying newborn makes it an available worker', () => {
    const session = new GameSession(42)
    const state = session.getState().state
    state.players = state.players.slice(0, 2)
    state.currentPlayerIndex = 0
    state.round = 1
    state.roundPhase = 'work'

    const p0 = state.players[0]!
    setActiveWorkerCount(p0, 2)
    setWorkersAtHome(state, p0, 0)
    const active = p0.workers.filter((w) => w.isActive).sort((a, b) => Number(a.id) - Number(b.id))
    active[0]!.isNewborn = true
    placeholderHands(state)
    session.loadState(state)

    const loaded = session.getState().state
    const lp0 = loaded.players[0]!
    expect(workersAvailable(loaded, lp0)).toBe(0)
    expect(newbornCount(lp0)).toBe(1)

    const lnb = lp0.workers.find((w) => w.isActive && w.isNewborn)!
    lnb.isNewborn = false
    releaseWorkerFromBoard(loaded, lp0.id, lnb.id)

    expect(workersAvailable(loaded, lp0)).toBe(1)
    expect(newbornCount(lp0)).toBe(0)
  })

  it('the rotation stops on a player whose only worker is a parked newborn (with A92)', () => {
    const session = new GameSession(42)
    const state = session.getState().state
    state.players = state.players.slice(0, 2)
    state.round = 1
    state.roundPhase = 'work'

    const p0 = state.players[0]!
    const p1 = state.players[1]!

    setActiveWorkerCount(p0, 2)
    setWorkersAtHome(state, p0, 0)
    p0.workers.filter((w) => w.isActive)[0]!.isNewborn = true
    p0.occupationPlayed.push(A92)
    p0.resources.food = 2

    setActiveWorkerCount(p1, 2)
    setWorkersAtHome(state, p1, 1)

    placeholderHands(state)
    session.loadState(state)

    const loaded = session.getState().state
    const lp0 = loaded.players[0]!

    expect(workersAvailable(loaded, lp0)).toBe(0)
    expect(newbornCount(lp0)).toBe(1)
    expect(lp0.occupationPlayed).toContain(A92)
    expect(session.withCtx(() => hasPendingExtraTurn(loaded, lp0))).toBe(true)

    expect(session.withCtx(() => nextSeatedPlayerIdx(loaded, loaded.players, 1))).toBe(0)
    expect(session.withCtx(() => nextSeatedPlayerIdx(loaded, loaded.players, 0))).toBe(1)
  })
})
