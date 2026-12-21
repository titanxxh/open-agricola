import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { setActiveWorkerCount } from '../../shared/domain/player'
import { createWorkSession } from './_helpers/session-fixtures'
import { bonusScore, playOccupation } from './_helpers/card-play-lifecycle'

const CARD_ID = 'H099_Handyman'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 8099,
    configure: state => {
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        Object.assign(player.resources, { food: 5 })
      }
      configure(state.players[0]!, state)
    },
  })
  sessions.push(session)
  return session
}

const offered = (response: SessionResponse) =>
  response.ok && response.interaction.stateId === 'wait'
  && (response.interaction.request.options ?? []).some(option => option.value === CARD_ID && !option.disabled)

describe('H099 Handyman', () => {
  it('positive: playable in round 10 and scores by fences, stables and people left in supply', () => {
    const played = playOccupation(setup((player, state) => {
      state.round = 10
      player.occupationHand = [CARD_ID]
    }), CARD_ID)
    expect(played.state.players[0]!.occupationPlayed).toContain(CARD_ID)
    expect(bonusScore(played, CARD_ID)).toBe(0)

    const full = setup(player => {
      player.occupationPlayed = [CARD_ID]
      player.supplyTokensConsumed = { fence: 14, stable: 4 }
      setActiveWorkerCount(player, 4)
    }).getState()
    expect(bonusScore(full, CARD_ID)).toBe(3)

    const empty = setup(player => {
      player.occupationPlayed = [CARD_ID]
      player.supplyTokensConsumed = { fence: 15, stable: 4 }
      setActiveWorkerCount(player, 5)
    }).getState()
    expect(bonusScore(empty, CARD_ID)).toBe(5)
  })

  it('negative: cannot be played in round 11', () => {
    const session = setup((player, state) => {
      state.round = 11
      player.occupationHand = [CARD_ID]
    })
    const response = session.takeAction(0, 'lessons')
    expect(offered(response)).toBe(false)
    expect(session.state.players[0]!.occupationPlayed).not.toContain(CARD_ID)
  })
})
