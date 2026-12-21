import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession } from './_helpers/session-fixtures'
import { playImprovement } from './_helpers/card-play-lifecycle'
import { anytimeExchangeSources } from './_helpers/negative-rule-audit'

const CARD_ID = 'G060_ShepherdsKitchen'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 7060,
    configure: state => {
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        Object.assign(player.resources, { food: 0, clay: 0, grain: 0, vegetable: 0, sheep: 0, boar: 0, cattle: 0 })
      }
      configure(state.players[0]!, state)
    },
  })
  sessions.push(session)
  return session
}

const minorOffered = (response: SessionResponse, cardId: string) => {
  const options = response.interaction.stateId === 'wait' ? response.interaction.request.options ?? [] : []
  return options.some(option => option.value === cardId
    || JSON.stringify(option.effectPreview ?? {}).includes(`minorImprovements.${cardId}.name`))
}

describe('G060 Shepherd’s Kitchen', () => {
  it('positive: with one sheep it is played for one clay', () => {
    const session = setup(player => {
      player.minorHand = [CARD_ID]
      player.resources.clay = 1
      player.resources.sheep = 1
      player.houseAnimals = { '1-0': 'sheep' }
    })
    const played = playImprovement(session, CARD_ID, 'meeting-place')
    expect(played.state.players[0]!.minorPlayed).toContain(CARD_ID)
    expect(played.state.players[0]!.resources).toMatchObject({ clay: 0, sheep: 1 })
  })

  it('positive: cooks a sheep into two food at any time', () => {
    const session = setup(player => {
      player.minorPlayed = [CARD_ID]
      player.resources.sheep = 1
      player.houseAnimals = { '1-0': 'sheep' }
    })
    let response = session.takeAnytimeAction(0, 'exchange')
    expect(response.ok, response.error).toBe(true)
    if (response.interaction.stateId !== 'wait') throw new Error('Expected the exchange menu')
    const option = (response.interaction.request.options ?? []).find(candidate => candidate.sourceCard === CARD_ID)
    expect(option).toBeDefined()
    response = session.resolveChoice(0, `bulk:${option!.value.split(':')[1]}=1`)

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources).toMatchObject({ sheep: 0, food: 2 })
  })

  it('negative: without a sheep the card cannot be played, and in hand it offers no recipe', () => {
    const session = setup(player => {
      player.minorHand = [CARD_ID]
      player.resources.clay = 1
    })
    const response = session.takeAction(0, 'meeting-place')
    expect(response.ok, response.error).toBe(true)
    expect(minorOffered(response, CARD_ID)).toBe(false)
    expect(response.state.players[0]!.minorHand).toContain(CARD_ID)

    const inHand = setup(player => {
      player.minorHand = [CARD_ID]
      player.resources.sheep = 1
      player.houseAnimals = { '1-0': 'sheep' }
    })
    expect(anytimeExchangeSources(inHand.getState())).not.toContain(CARD_ID)
  })
})
