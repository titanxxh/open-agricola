import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession } from './_helpers/session-fixtures'
import { bonusScore } from './_helpers/card-play-lifecycle'
import { anytimeExchangeSources } from './_helpers/negative-rule-audit'

const CARD_ID = 'H102_GameDesigner'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 8102,
    configure: state => {
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        Object.assign(player.resources, { food: 0, wood: 0, clay: 0, reed: 0, stone: 0, vegetable: 0 })
      }
      configure(state.players[0]!, state)
    },
  })
  sessions.push(session)
  return session
}

const options = (response: SessionResponse) =>
  response.interaction.stateId === 'wait' ? response.interaction.request.options ?? [] : []

describe('H102 Game Designer', () => {
  it('positive: one of each building resource becomes a food, a vegetable and a bonus point', () => {
    const session = setup(player => {
      player.occupationPlayed = [CARD_ID]
      Object.assign(player.resources, { wood: 2, clay: 1, reed: 1, stone: 1 })
    })
    const menu = session.takeAnytimeAction(0, 'exchange')
    expect(menu.ok, menu.error).toBe(true)
    const option = options(menu).find(candidate => candidate.sourceCard === CARD_ID)
    expect(option, JSON.stringify(options(menu))).toBeDefined()
    const response = session.resolveChoice(0, `bulk:${option!.value.split(':')[1]}=1`)
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources).toMatchObject({
      wood: 1, clay: 0, reed: 0, stone: 0, food: 1, vegetable: 1,
    })
    expect(bonusScore(response, CARD_ID)).toBe(1)
  })

  it('negative: without stone there is no set, and the card in hand offers nothing', () => {
    const missing = setup(player => {
      player.occupationPlayed = [CARD_ID]
      Object.assign(player.resources, { wood: 2, clay: 2, reed: 2 })
    })
    expect(anytimeExchangeSources(missing.getState())).not.toContain(CARD_ID)

    const inHand = setup(player => {
      player.occupationHand = [CARD_ID]
      Object.assign(player.resources, { wood: 1, clay: 1, reed: 1, stone: 1 })
    })
    expect(anytimeExchangeSources(inHand.getState())).not.toContain(CARD_ID)
  })
})
