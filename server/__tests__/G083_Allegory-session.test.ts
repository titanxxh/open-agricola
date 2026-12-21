import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession } from './_helpers/session-fixtures'
import { playImprovement } from './_helpers/card-play-lifecycle'

const CARD_ID = 'G083_Allegory'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 7083,
    configure: state => {
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        Object.assign(player.resources, { food: 0, wood: 0, sheep: 0, boar: 0, cattle: 0 })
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

const PASTURES = ['sheep', 'boar', 'cattle'].map((type, index) => ({
  id: `${type}-pasture`, tiles: [{ row: 0, col: 2 + index }], animalType: null, animalCount: 0,
}))

describe('G083 Allegory', () => {
  it('positive: paying five wood gives one sheep, one wild boar and one cattle', () => {
    const session = setup(player => {
      player.minorHand = [CARD_ID]
      player.resources.wood = 5
      player.pastures = PASTURES.map(pasture => ({ ...pasture }))
    })
    let response = playImprovement(session, CARD_ID, 'meeting-place')
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources).toMatchObject({ wood: 0, sheep: 1, boar: 1, cattle: 1 })

    if (response.interaction.stateId === 'wait' && response.interaction.request.kind === 'animal-reorg') {
      response = session.resolveChoice(0, 'confirm', {
        zones: ['sheep', 'boar', 'cattle'].map(type => ({ id: `${type}-pasture`, zoneType: 'pasture', animalType: type, animalCount: 1 })),
      })
      expect(response.ok, response.error).toBe(true)
    }
    expect(response.state.players[0]!.minorPlayed).toContain(CARD_ID)
    expect(response.state.players[0]!.resources).toMatchObject({ sheep: 1, boar: 1, cattle: 1 })
    expect(response.state.log).toContainEqual(expect.objectContaining({
      key: 'log.cardEffectGain',
      params: expect.objectContaining({ cardId: CARD_ID, gain: { sheep: 1, boar: 1, cattle: 1 } }),
    }))
  })

  it('negative: with four wood the card is not offered', () => {
    const session = setup(player => {
      player.minorHand = [CARD_ID]
      player.resources.wood = 4
    })
    const response = session.takeAction(0, 'meeting-place')

    expect(response.ok, response.error).toBe(true)
    expect(minorOffered(response, CARD_ID)).toBe(false)
    expect(response.state.players[0]!.resources).toMatchObject({ wood: 4, sheep: 0, boar: 0, cattle: 0 })
  })
})
