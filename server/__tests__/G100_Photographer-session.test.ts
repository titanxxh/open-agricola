import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { familySize } from '../../shared/domain/player'
import { createWorkSession, revealRoundSpaces } from './_helpers/session-fixtures'

const CARD_ID = 'G100_Photographer'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 7100,
    configure: state => {
      state.round = 7
      state.availableMajorImprovements = []
      revealRoundSpaces(state, 'wish-children', 'house-redevelopment')
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        Object.assign(player.resources, { food: 0, wood: 0, clay: 0, reed: 0, stone: 0 })
      }
      const owner = state.players[0]!
      owner.houseType = 'wood'
      owner.rooms = 3
      owner.roomTiles = [{ row: 0, col: 0 }, { row: 1, col: 0 }, { row: 2, col: 0 }]
      configure(owner, state)
    },
  })
  sessions.push(session)
  return session
}

const bonusVp = (response: SessionResponse) => response.state.players[0]!.cardStates[CARD_ID]?.counters?.bonusVp ?? 0

const renovate = (session: GameSession) => {
  const response = session.takeAction(0, 'house-redevelopment')
  expect(response.ok, response.error).toBe(true)
  return response.interaction.stateId === 'wait' && response.interaction.promptKey === 'ui.interactionChooseRenovationTarget'
    ? session.resolveChoice(0, 'clay')
    : response
}

describe('G100 Photographer', () => {
  it('positive: a Family Growth action gives one bonus point', () => {
    const response = setup(player => { player.occupationPlayed = [CARD_ID] }).takeAction(0, 'wish-children')
    expect(response.ok, response.error).toBe(true)
    expect(familySize(response.state.players[0]!)).toBe(3)
    expect(bonusVp(response)).toBe(1)
  })

  it('positive: renovating the house gives one bonus point', () => {
    const response = renovate(setup(player => {
      player.occupationPlayed = [CARD_ID]
      Object.assign(player.resources, { clay: 3, reed: 1 })
    }))
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.houseType).toBe('clay')
    expect(bonusVp(response)).toBe(1)
  })

  it('negative: other actions, an opponent\'s Family Growth and the card in hand give nothing', () => {
    const other = setup(player => { player.occupationPlayed = [CARD_ID] }).takeAction(0, 'day-laborer')
    expect(other.ok, other.error).toBe(true)
    expect(bonusVp(other)).toBe(0)

    const opponent = setup((player, state) => {
      player.occupationPlayed = [CARD_ID]
      state.currentPlayerIndex = 1
      state.players[1]!.rooms = 3
      state.players[1]!.roomTiles = [{ row: 0, col: 0 }, { row: 1, col: 0 }, { row: 2, col: 0 }]
    }).takeAction(1, 'wish-children')
    expect(opponent.ok, opponent.error).toBe(true)
    expect(familySize(opponent.state.players[1]!)).toBe(3)
    expect(bonusVp(opponent)).toBe(0)

    const inHand = setup(player => { player.occupationHand = [CARD_ID] }).takeAction(0, 'wish-children')
    expect(inHand.ok, inHand.error).toBe(true)
    expect(bonusVp(inHand)).toBe(0)
  })
})
