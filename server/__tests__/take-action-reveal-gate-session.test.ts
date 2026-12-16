import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession } from '../game/authoritative-session'
import type { GameState } from '../../shared/contract/types'
import type { InitialStateOptions } from '../../shared/session/state-bootstrap'
import { createWorkSession } from './_helpers/session-fixtures'
import { assertRejectedUnchanged } from './_helpers/negative-rule-audit'

describe('takeAction admits a round space only once it is open', () => {
  const sessions: GameSession[] = []
  afterEach(() => sessions.splice(0).forEach((session) => session.dispose()))

  const setup = (round: number, configure?: (state: GameState) => void, options?: InitialStateOptions) => {
    const session = createWorkSession({
      seed: 42,
      options,
      configure: (state) => {
        state.round = round
        state.currentPlayerIndex = 0
        state.players.forEach((player) => { player.resources.wood = 6 })
        configure?.(state)
      },
    })
    sessions.push(session)
    return session
  }
  const openRound = (session: GameSession, spaceId: string) =>
    session.getState().state.roundActionOrder.indexOf(spaceId) + 1
  const requestKind = (response: ReturnType<GameSession['takeAction']>) =>
    response.interaction.stateId === 'wait' ? response.interaction.request.kind : undefined

  it('rejects an affordable round space before its round and admits it from that round', () => {
    const early = setup(1)
    const due = openRound(early, 'fencing')
    expect(due).toBeGreaterThan(1)
    expect(early.getActionAvailability(0).fencing).toBe(false)
    assertRejectedUnchanged(early, () => early.takeAction(0, 'fencing'))

    const open = setup(due)
    expect(open.getActionAvailability(0).fencing).toBe(true)
    const response = open.takeAction(0, 'fencing')
    expect(response.ok, response.error).toBe(true)
    expect(requestKind(response)).toBe('farm-select')
  })

  it('lets the exclusive owner use an unopened space early and keeps the other player out', () => {
    const exclusive = (current: number) => setup(1, (state) => {
      state.currentPlayerIndex = current
      const space = state.actionSpaces.find((entry) => entry.id === 'fencing')!
      space.exclusiveUse = {
        playerId: state.players[0]!.id,
        sourceCardId: 'B023_FinalScenario',
        untilRound: state.roundActionOrder.indexOf('fencing') + 1,
      }
    })

    const owner = exclusive(0)
    expect(owner.getActionAvailability(0).fencing).toBe(true)
    const response = owner.takeAction(0, 'fencing')
    expect(response.ok, response.error).toBe(true)
    expect(requestKind(response)).toBe('farm-select')

    const other = exclusive(1)
    expect(other.getActionAvailability(1).fencing).toBe(false)
    assertRejectedUnchanged(other, () => other.takeAction(1, 'fencing'))
  })

  it('keeps a space outside the round order closed until its first round', () => {
    const SPACE = 'modest-wish-children-56'
    const withRoom = (round: number) => setup(round, (state) => {
      const player = state.players[0]!
      player.rooms = 3
      player.roomTiles.push({ row: 0, col: 0 })
    }, { playerCount: 5 })

    const early = withRoom(1)
    const state = early.getState().state
    expect(state.roundActionOrder).not.toContain(SPACE)
    const due = state.actionSpaces.find((space) => space.id === SPACE)!.roundAvailable
    expect(due).toBeGreaterThan(1)
    expect(early.getActionAvailability(0)[SPACE]).toBe(false)
    assertRejectedUnchanged(early, () => early.takeAction(0, SPACE))

    const open = withRoom(due)
    expect(open.getActionAvailability(0)[SPACE]).toBe(true)
    const response = open.takeAction(0, SPACE)
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.workers.filter((worker) => worker.isActive)).toHaveLength(3)
  })
})
