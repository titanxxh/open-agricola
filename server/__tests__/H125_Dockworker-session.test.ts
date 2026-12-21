import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession } from './_helpers/session-fixtures'
import { anytimeExchangeSources } from './_helpers/negative-rule-audit'

const CARD_ID = 'H125_Dockworker'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 8125,
    configure: state => {
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        Object.assign(player.resources, { food: 0, wood: 0, clay: 0, reed: 0, stone: 0, grain: 0 })
      }
      configure(state.players[0]!, state)
    },
  })
  sessions.push(session)
  return session
}

const options = (response: SessionResponse) =>
  response.interaction.stateId === 'wait' ? response.interaction.request.options ?? [] : []

const recipeIndex = (response: SessionResponse, paid: Record<string, number>, gained: Record<string, number>) => {
  const option = options(response).find(candidate => candidate.sourceCard === CARD_ID
    && candidate.effectPreview?.kind === 'resourceExchange'
    && JSON.stringify(candidate.effectPreview.resourcesPaid) === JSON.stringify(paid)
    && JSON.stringify(candidate.effectPreview.resourcesGained) === JSON.stringify(gained))
  expect(option, JSON.stringify(options(response))).toBeDefined()
  return option!.value.split(':')[1]
}

describe('H125 Dockworker', () => {
  it('positive: exchanges three wood for a stone and two grain for a clay', () => {
    const session = setup(player => {
      player.occupationPlayed = [CARD_ID]
      Object.assign(player.resources, { wood: 3, grain: 2 })
    })
    const menu = session.takeAnytimeAction(0, 'exchange')
    expect(menu.ok, menu.error).toBe(true)
    const wood = recipeIndex(menu, { wood: 3 }, { stone: 1 })
    const grain = recipeIndex(menu, { grain: 2 }, { clay: 1 })
    const response = session.resolveChoice(0, `bulk:${wood}=1,${grain}=1`)
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources).toMatchObject({ wood: 0, grain: 0, stone: 1, clay: 1 })
  })

  it('negative: two wood is not enough and the card in hand offers nothing', () => {
    const short = setup(player => {
      player.occupationPlayed = [CARD_ID]
      player.resources.wood = 2
    })
    expect(anytimeExchangeSources(short.getState())).not.toContain(CARD_ID)

    const inHand = setup(player => {
      player.occupationHand = [CARD_ID]
      Object.assign(player.resources, { wood: 3, clay: 2 })
    })
    expect(anytimeExchangeSources(inHand.getState())).not.toContain(CARD_ID)
  })
})
