import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { createWorkSession } from './_helpers/session-fixtures'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { playOccupation } from './_helpers/card-play-lifecycle'

const CARD_ID = 'H144_ReedCollector'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (round: number, configure: (player: PlayerState, state: GameState) => void = () => {}) => {
  const session = createWorkSession({
    seed: 8144,
    configure: state => {
      state.round = round
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        Object.assign(player.resources, { food: 20, grain: 0, reed: 0 })
      }
      state.players[0]!.occupationHand = [CARD_ID]
      configure(state.players[0]!, state)
    },
  })
  sessions.push(session)
  return session
}

const scheduled = (response: SessionResponse) => response.state.futureMeeples
  .filter(entry => entry.cardId === CARD_ID)
  .map(entry => [entry.round, entry.resources])
  .sort(([left], [right]) => Number(left) - Number(right))

const endRound = (session: GameSession) => {
  for (const player of session.state.players) markAllWorkersUsed(session.state, player)
  session.loadState(session.state)
  return autoAdvanceRoundEnd(session)
}

describe('H144 Reed Collector', () => {
  it('positive: schedules reed on the next four rounds and pays it out at the start of the next round', () => {
    const session = setup(7)
    const played = playOccupation(session, CARD_ID)
    expect(played.state.players[0]!.occupationPlayed).toContain(CARD_ID)
    expect(scheduled(played)).toEqual([8, 9, 10, 11].map(round => [round, { reed: 1 }]))

    const next = endRound(session)
    expect(next.state.round).toBe(8)
    expect(next.state.players[0]!.resources.reed).toBe(1)
    expect(next.state.players[1]!.resources.reed).toBe(0)
    expect(scheduled(next).map(([round]) => round)).toEqual([9, 10, 11])
  })

  it('negative: played in round 12 only the remaining rounds get reed, and the card in hand schedules nothing', () => {
    const late = playOccupation(setup(12), CARD_ID)
    expect(scheduled(late).map(([round]) => round)).toEqual([13, 14])

    const inHand = setup(7)
    const next = endRound(inHand)
    expect(next.state.round).toBe(8)
    expect(next.state.players[0]!.resources.reed).toBe(0)
    expect(scheduled(next)).toEqual([])
  })
})
