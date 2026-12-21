import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession, revealRoundSpaces } from './_helpers/session-fixtures'
import { playImprovement } from './_helpers/card-play-lifecycle'

const CARD_ID = 'G077_StoneSupport'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 7077,
    configure: state => {
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        Object.assign(player.resources, { food: 0, wood: 0, clay: 0, reed: 0, stone: 0 })
      }
      configure(state.players[0]!, state)
    },
  })
  sessions.push(session)
  return session
}

const renovationSetup = (played: boolean, resources: Partial<PlayerState['resources']>) => setup((player, state) => {
  state.round = 6
  state.availableMajorImprovements = []
  revealRoundSpaces(state, 'house-redevelopment')
  if (played) player.minorPlayed = [CARD_ID]
  player.houseType = 'wood'
  player.rooms = 2
  player.roomTiles = [{ row: 1, col: 0 }, { row: 2, col: 0 }]
  Object.assign(player.resources, resources)
})

const renovateToClay = (session: GameSession): SessionResponse => {
  const response = session.takeAction(0, 'house-redevelopment')
  expect(response.ok, response.error).toBe(true)
  return response.interaction.stateId === 'wait' && response.interaction.promptKey === 'ui.interactionChooseRenovationTarget'
    ? session.resolveChoice(0, 'clay')
    : response
}

describe('G077 Stone Support', () => {
  it('positive: is played for one stone', () => {
    const session = setup(player => {
      player.minorHand = [CARD_ID]
      player.resources.stone = 1
    })
    const response = playImprovement(session, CARD_ID, 'meeting-place')

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.minorPlayed).toContain(CARD_ID)
    expect(response.state.players[0]!.resources.stone).toBe(0)
  })

  it('positive: renovates from wood to clay paying only the reed', () => {
    const session = renovationSetup(true, { reed: 1 })
    const response = renovateToClay(session)

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]).toMatchObject({ houseType: 'clay', resources: { clay: 0, reed: 0 } })
    const paid = response.state.events.find(event => event.type === 'resource.paid' && event.paymentFor === 'renovation')
    expect(paid?.type === 'resource.paid' ? paid.resources : undefined).toMatchObject({ reed: 1 })
    expect(paid?.type === 'resource.paid' ? paid.resources.clay ?? 0 : undefined).toBe(0)
  })

  it('negative: without the card the clay is still needed', () => {
    const session = renovationSetup(false, { reed: 1 })
    expect(session.getActionAvailability(0)['house-redevelopment']).toBe(false)
    const response = session.takeAction(0, 'house-redevelopment')

    expect(response.ok).toBe(false)
    expect(response.state.players[0]!.houseType).toBe('wood')
    expect(response.state.players[0]!.resources.reed).toBe(1)
  })
})
