import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession } from './_helpers/session-fixtures'
import { bonusScore } from './_helpers/card-play-lifecycle'

const CARD_ID = 'H038_Rake'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 8038,
    configure: state => {
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        Object.assign(player.resources, { food: 0, wood: 0 })
      }
      configure(state.players[0]!, state)
    },
  })
  sessions.push(session)
  return session
}

const fields = (count: number) => Array.from({ length: count }, (_, col) => ({ row: 0, col, crop: null, amount: 0 }))

describe('H038 Rake', () => {
  it('positive: five field tiles score two bonus points', () => {
    const session = setup(player => {
      player.minorPlayed = [CARD_ID]
      player.fields = fields(5) as PlayerState['fields']
    })
    expect(bonusScore(session.getState(), CARD_ID)).toBe(2)
  })

  it('negative: four field tiles score nothing', () => {
    const session = setup(player => {
      player.minorPlayed = [CARD_ID]
      player.fields = fields(4) as PlayerState['fields']
    })
    expect(bonusScore(session.getState(), CARD_ID)).toBe(0)
  })

  it('negative: with a card that provides a field, five fields are not enough', () => {
    const session = setup(player => {
      player.minorPlayed = [CARD_ID, 'C070_LettucePatch']
      player.fields = fields(4) as PlayerState['fields']
    })
    expect(bonusScore(session.getState(), CARD_ID)).toBe(0)
  })

  it('positive: with a card that provides a field, six fields score two bonus points', () => {
    const session = setup(player => {
      player.minorPlayed = [CARD_ID, 'C070_LettucePatch']
      player.fields = fields(5) as PlayerState['fields']
    })
    expect(bonusScore(session.getState(), CARD_ID)).toBe(2)
  })
})
