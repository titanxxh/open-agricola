import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { takeMajorImprovementFromSupply } from '../../shared/cards/major/supply'
import { createWorkSession } from './_helpers/session-fixtures'
import { choose, playOccupation } from './_helpers/card-play-lifecycle'

const CARD_ID = 'G113_OvenAdmirer'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 7113,
    configure: state => {
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        player.pastures = []
        Object.assign(player.resources, { food: 5, vegetable: 0, sheep: 0, boar: 0, cattle: 0 })
      }
      state.players[0]!.occupationHand = [CARD_ID]
      configure(state.players[0]!, state)
      for (const player of state.players) {
        for (const card of player.improvements) takeMajorImprovementFromSupply(state, card)
      }
    },
  })
  sessions.push(session)
  return session
}

describe('G113 Oven Admirer', () => {
  it('positive: with the Stone Oven the owner gets two vegetables and an animal of choice', () => {
    const session = setup(player => { player.improvements = ['Major_StoneOven'] })
    const offered = playOccupation(session, CARD_ID)
    expect(offered.state.players[0]!.occupationPlayed).toContain(CARD_ID)
    expect(offered.state.players[0]!.resources.vegetable).toBe(2)
    const options = offered.interaction.stateId === 'wait' ? offered.interaction.request.options ?? [] : []
    expect(options.filter(option => !option.disabled)).toHaveLength(3)
    const boar = options.find(option => JSON.stringify(option).includes('resources.boar'))
    const response = choose(session, offered, boar!.value)
    expect(response.state.players[0]!.resources).toMatchObject({ vegetable: 2, boar: 1, sheep: 0, cattle: 0 })
  })

  it('negative: without the Stone Oven, a Clay Oven or an opponent\'s Stone Oven gives nothing', () => {
    const response = playOccupation(setup((player, state) => {
      player.improvements = ['Major_ClayOven']
      state.players[1]!.improvements = ['Major_StoneOven']
    }), CARD_ID)
    expect(response.state.players[0]!.occupationPlayed).toContain(CARD_ID)
    expect(response.state.players[0]!.resources).toMatchObject({ vegetable: 0, sheep: 0, boar: 0, cattle: 0 })
    expect(response.state.events.some(event => event.type === 'resource.moved' && event.sourceCardId === CARD_ID)).toBe(false)
  })
})
