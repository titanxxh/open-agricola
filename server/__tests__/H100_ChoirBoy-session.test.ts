import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { setActiveWorkerCount } from '../../shared/domain/player'
import { createWorkSession } from './_helpers/session-fixtures'
import { bonusScore, playOccupation } from './_helpers/card-play-lifecycle'

const CARD_ID = 'H100_ChoirBoy'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 8100,
    configure: state => {
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        Object.assign(player.resources, { food: 5, wood: 0, clay: 0, reed: 0, stone: 0, grain: 0, vegetable: 0 })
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

describe('H100 Choir Boy', () => {
  it('positive: playable in round 11 with three goods and scores one point per person', () => {
    const played = playOccupation(setup((player, state) => {
      state.round = 11
      player.occupationHand = [CARD_ID]
      Object.assign(player.resources, { wood: 1, reed: 1, grain: 1 })
    }), CARD_ID)
    expect(played.state.players[0]!.occupationPlayed).toContain(CARD_ID)
    expect(bonusScore(played, CARD_ID)).toBe(2)

    const larger = setup(player => {
      player.occupationPlayed = [CARD_ID]
      setActiveWorkerCount(player, 4)
    }).getState()
    expect(bonusScore(larger, CARD_ID)).toBe(4)
  })

  it('negative: four goods or round 12 block playing it', () => {
    const rich = setup(player => {
      player.occupationHand = [CARD_ID]
      Object.assign(player.resources, { wood: 1, reed: 1, grain: 1, vegetable: 1 })
    })
    expect(offered(rich.takeAction(0, 'lessons'))).toBe(false)
    expect(rich.state.players[0]!.occupationPlayed).not.toContain(CARD_ID)

    const late = setup((player, state) => {
      state.round = 12
      player.occupationHand = [CARD_ID]
    })
    expect(offered(late.takeAction(0, 'lessons'))).toBe(false)
    expect(late.state.players[0]!.occupationPlayed).not.toContain(CARD_ID)
  })
})
