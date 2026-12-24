import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession } from './_helpers/session-fixtures'
import { bonusScore, playImprovement } from './_helpers/card-play-lifecycle'

const CARD_ID = 'G033_CandyRoom'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 7033,
    configure: state => {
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

const take = (spaceId: string, configure: (player: PlayerState, state: GameState) => void, actor = 0) => {
  const response = setup((player, state) => {
    state.currentPlayerIndex = actor
    configure(player, state)
  }).takeAction(actor, spaceId)
  expect(response.ok, response.error).toBe(true)
  return response
}

const minorOffered = (response: SessionResponse, cardId: string) => {
  const options = response.interaction.stateId === 'wait' ? response.interaction.request.options ?? [] : []
  return options.some(option => option.value === cardId
    || JSON.stringify(option.effectPreview ?? {}).includes(`minorImprovements.${cardId}.name`))
}

describe('G033 Candy Room', () => {
  it.each(['fishing', 'day-laborer'])('positive: food from %s also gives one bonus point', space => {
    const response = take(space, player => { player.minorPlayed = [CARD_ID] })
    expect(bonusScore(response, CARD_ID)).toBe(1)
  })

  it('positive: a stone house allows playing it for one food', () => {
    const response = playImprovement(setup(player => {
      player.minorHand = [CARD_ID]
      player.houseType = 'stone'
      player.resources.food = 1
    }), CARD_ID, 'meeting-place')
    expect(response.state.players[0]!.minorPlayed).toContain(CARD_ID)
    expect(response.state.players[0]!.resources.food).toBe(0)
  })

  it('negative: food from a card, and an opponent\'s food, give no point', () => {
    const card = take('reed-bank', player => { player.minorPlayed = [CARD_ID, 'H053_LandingNet'] })
    expect(card.state.players[0]!.resources.food).toBe(2)
    expect(bonusScore(card, CARD_ID)).toBe(0)

    const opponent = take('fishing', player => { player.minorPlayed = [CARD_ID] }, 1)
    expect(opponent.state.players[1]!.resources.food).toBe(1)
    expect(bonusScore(opponent, CARD_ID)).toBe(0)
  })

  it('negative: a clay house does not meet the prerequisite', () => {
    const response = take('meeting-place', player => {
      player.minorHand = [CARD_ID]
      player.houseType = 'clay'
      player.resources.food = 1
    })
    expect(minorOffered(response, CARD_ID)).toBe(false)
    expect(response.state.players[0]!.minorHand).toContain(CARD_ID)
  })
})
