import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { createWorkSession } from './_helpers/session-fixtures'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { playOccupation } from './_helpers/card-play-lifecycle'

const CARD_ID = 'H164_MasterShepherd'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 8164,
    configure: state => {
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        Object.assign(player.resources, { food: 0, wood: 0, clay: 0, reed: 0, stone: 0, grain: 0, vegetable: 0, sheep: 0, boar: 0, cattle: 0 })
      }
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

const inRound = (round: number, configure: (player: PlayerState) => void = () => {}) => setup((player, state) => {
  state.round = round
  player.occupationHand = [CARD_ID]
  configure(player)
})

describe('H164 Master Shepherd', () => {
  it('positive: played in round 6 it schedules sheep and pays it out when the first of those rounds starts', () => {
    const session = inRound(6)
    const played = playOccupation(session, CARD_ID)
    expect(played.state.players[0]!.occupationPlayed).toContain(CARD_ID)
    expect(scheduled(played)).toEqual([7, 8, 9].map(round => [round, { sheep: 1 }]))
    const before = played.state.players[0]!.resources.sheep

    const next = endRound(session)
    expect(next.state.round).toBe(7)
    expect(next.state.players[0]!.resources.sheep - before).toBe(1)
    expect(scheduled(next).map(([round]) => round)).toEqual([8, 9])
  })

  it('positive: played in round 13 it only covers the remaining rounds', () => {
    const session = inRound(13)
    expect(scheduled(playOccupation(session, CARD_ID)).map(([round]) => round)).toEqual([14])
  })

  it('negative: the card in hand schedules nothing, and nothing goes to the opponent', () => {
    const session = inRound(6)
    const next = endRound(session)
    expect(next.state.players[0]!.occupationHand).toContain(CARD_ID)
    expect(scheduled(next)).toEqual([])

    const owned = inRound(6)
    playOccupation(owned, CARD_ID)
    const before = owned.state.players[1]!.resources.sheep
    expect(endRound(owned).state.players[1]!.resources.sheep).toBe(before)
  })
})
