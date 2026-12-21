import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession, revealRoundSpaces } from './_helpers/session-fixtures'
import { playImprovement } from './_helpers/card-play-lifecycle'

const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 6078,
    configure: state => {
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        Object.assign(player.resources, { food: 0, wood: 0, clay: 0, reed: 0, stone: 0, grain: 0, vegetable: 0, sheep: 0, boar: 0, cattle: 0 })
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

const CARD_ID = 'F078_FullBottomedWig'

const renovationSetup = (played: boolean) => setup((player, state) => {
  state.round = 6
  revealRoundSpaces(state, 'house-redevelopment')
  if (played) player.minorPlayed = [CARD_ID]
  player.houseType = 'wood'
  player.rooms = 2
  player.roomTiles = [{ row: 1, col: 0 }, { row: 2, col: 0 }]
  player.resources.clay = 2
})

describe('F078 Full-Bottomed Wig', () => {
  it('positive: renovates from wood to clay without reed', () => {
    const session = renovationSetup(true)
    let response = session.takeAction(0, 'house-redevelopment')
    expect(response.ok, response.error).toBe(true)
    if (response.interaction.stateId === 'wait' && response.interaction.promptKey === 'ui.interactionChooseRenovationTarget') {
      response = session.resolveChoice(0, 'clay')
    }

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]).toMatchObject({ houseType: 'clay', resources: { clay: 0, reed: 0 } })
    const paid = response.state.events.find(event => event.type === 'resource.paid' && event.paymentFor === 'renovation')
    expect(paid?.type === 'resource.paid' ? paid.resources : undefined).toMatchObject({ clay: 2 })
    expect(paid?.type === 'resource.paid' ? paid.resources.reed ?? 0 : undefined).toBe(0)
  })

  it('negative: without the card the reed is still needed', () => {
    const session = renovationSetup(false)
    expect(session.getActionAvailability(0)['house-redevelopment']).toBe(false)
    const response = session.takeAction(0, 'house-redevelopment')
    expect(response.ok).toBe(false)
    expect(response.state.players[0]!.houseType).toBe('wood')
  })

  it('positive: three sheep allow playing it for free', () => {
    const session = setup(player => {
      player.minorHand = [CARD_ID]
      player.resources.sheep = 3
      player.pastures = [{ id: 'wig-pasture', tiles: [{ row: 0, col: 4 }], animalType: 'sheep', animalCount: 2 }]
      player.houseAnimals = { '1-0': 'sheep' }
    })
    const response = playImprovement(session, CARD_ID, 'meeting-place')

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.minorPlayed).toContain(CARD_ID)
    expect(response.state.players[0]!.resources.sheep).toBe(3)
  })

  it('negative: with two sheep the prerequisite rejects the card', () => {
    const session = setup(player => {
      player.minorHand = [CARD_ID]
      player.resources.sheep = 2
      player.pastures = [{ id: 'wig-pasture', tiles: [{ row: 0, col: 4 }], animalType: 'sheep', animalCount: 2 }]
    })
    const response = session.takeAction(0, 'meeting-place')

    expect(response.ok, response.error).toBe(true)
    expect(minorOffered(response, CARD_ID)).toBe(false)
    expect(response.state.players[0]!.minorHand).toContain(CARD_ID)
  })
})
