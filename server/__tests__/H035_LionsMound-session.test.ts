import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { createWorkSession } from './_helpers/session-fixtures'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { bonusScore, playImprovement } from './_helpers/card-play-lifecycle'

const CARD_ID = 'H035_LionsMound'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void, playerCount = 2) => {
  const session = createWorkSession({
    seed: 8035,
    options: { playerCount },
    configure: state => {
      state.round = 11
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        Object.assign(player.resources, { food: 0, wood: 0, clay: 0, reed: 0, stone: 0, grain: 0, vegetable: 0 })
      }
      configure(state.players[0]!, state)
    },
  })
  sessions.push(session)
  return session
}

const occupyRound = (state: GameState, playerIndex: number, ...rounds: number[]) => {
  const player = state.players[playerIndex]!
  for (const round of rounds) {
    state.actionSpaces.find(space => space.id === state.roundActionOrder[round - 1])!.takenBy
      .push({ playerId: player.id, workerId: player.workers[0]!.id })
  }
}

const endWorkPhase = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = setup((player, state) => {
    for (const seat of state.players) {
      seat.resources.food = 20
      markAllWorkersUsed(state, seat)
    }
    configure(player, state)
  })
  return autoAdvanceRoundEnd(session)
}

const minorOffered = (response: SessionResponse, cardId: string) => {
  const options = response.interaction.stateId === 'wait' ? response.interaction.request.options ?? [] : []
  return options.some(option => option.value === cardId
    || JSON.stringify(option.effectPreview ?? {}).includes(`minorImprovements.${cardId}.name`))
}

describe('H035 Lions Mound', () => {
  it('positive: occupying the lowest occupied round space scores one point', () => {
    const response = endWorkPhase((player, state) => {
      player.minorPlayed = [CARD_ID]
      occupyRound(state, 0, 3)
      occupyRound(state, 1, 5)
    })
    expect(bonusScore(response, CARD_ID)).toBe(1)
  })

  it('negative: an opponent on a lower round space, or no own worker on a round space, scores nothing', () => {
    expect(bonusScore(endWorkPhase((player, state) => {
      player.minorPlayed = [CARD_ID]
      occupyRound(state, 0, 5)
      occupyRound(state, 1, 3)
    }), CARD_ID)).toBe(0)
    expect(bonusScore(endWorkPhase(player => { player.minorPlayed = [CARD_ID] }), CARD_ID)).toBe(0)
  })

  it.each([
    { playerCount: 2, round: 10, playable: false },
    { playerCount: 2, round: 11, playable: true },
    { playerCount: 3, round: 8, playable: false },
    { playerCount: 3, round: 9, playable: true },
    { playerCount: 4, round: 6, playable: false },
    { playerCount: 4, round: 7, playable: true },
  ])('with $playerCount players in round $round playing it is allowed: $playable', ({ playerCount, round, playable }) => {
    const session = setup((player, state) => {
      state.round = round
      player.minorHand = [CARD_ID]
      player.resources.clay = 5
    }, playerCount)
    if (playable) {
      const response = playImprovement(session, CARD_ID, 'meeting-place')
      expect(response.state.players[0]!.minorPlayed).toContain(CARD_ID)
      expect(response.state.players[0]!.resources.clay).toBe(0)
      return
    }
    const response = session.takeAction(0, 'meeting-place')
    expect(response.ok, response.error).toBe(true)
    expect(minorOffered(response, CARD_ID)).toBe(false)
    expect(response.state.players[0]!.minorHand).toContain(CARD_ID)
  })
})
