import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createIrrigationGame, irrigationVariants, ownMill } from './_helpers/irrigation-fixtures'

const CARD_ID = 'W054_ArtisansLunch'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

describe.each(irrigationVariants)('W054 Artisan\'s Lunch: %s', (_name, options) => {
  const use = (spaceId: string, configure: (player: PlayerState, state: GameState) => void, actor = 0) => {
    const session = createIrrigationGame((state, player) => {
      state.currentPlayerIndex = actor
      configure(player, state)
    }, options)
    sessions.push(session)
    let response = session.takeAction(actor, spaceId)
    const foodBeforeChoice = response.state.players[actor]!.resources.food
    if (response.interaction.stateId === 'wait' && response.interaction.request.kind === 'choice') {
      const fruit = response.interaction.request.options.find(option => JSON.stringify(option).includes('"fruit":1'))
      response = session.resolveChoice(actor, fruit!.value)
    }
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[actor]!.resources.food).toBe(foodBeforeChoice)
    return response.state.players.map(player => player.resources)
  }

  it('positive: the owner gets 1 food with the goods of Fruit Seeds', () => {
    expect(use('fruit-seeds', player => { player.minorPlayed = [CARD_ID] })[0]).toMatchObject({ food: 21, fruit: 1, cider: 1 })
  })

  it('positive: the space gives the food also when a mill covers it', () => {
    expect(use('fruit-seeds', (player, state) => {
      player.minorPlayed = [CARD_ID]
      ownMill(state, 1, 'Cider', 'fruit-seeds')
    })[0]).toMatchObject({ food: 21, fruit: 1, cider: 2 })
  })

  it('negative: another space, another player and the card in the hand give nothing', () => {
    expect(use('clay-pit', player => { player.minorPlayed = [CARD_ID] })[0]).toMatchObject({ food: 20, clay: 1 })
    expect(use('fruit-seeds', player => { player.minorPlayed = [CARD_ID] }, 1)).toMatchObject([{ food: 20 }, { food: 20, fruit: 1 }])
    expect(use('fruit-seeds', player => { player.minorHand = [CARD_ID] })[0]).toMatchObject({ food: 20, fruit: 1 })
  })
})
