import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession } from './_helpers/session-fixtures'
import { playOccupation } from './_helpers/card-play-lifecycle'

const CARD_ID = 'H090_SelfMadeMan'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void = () => {}) => {
  const session = createWorkSession({
    seed: 8090,
    configure: state => {
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        player.fields = []
        Object.assign(player.resources, { food: 5, wood: 0, clay: 0, reed: 0, stone: 0 })
      }
      state.players[0]!.occupationHand = [CARD_ID]
      configure(state.players[0]!, state)
    },
  })
  sessions.push(session)
  return session
}

describe('H090 Self-Made Man', () => {
  it('positive: a two-room wooden house is renovated for free and then a field is plowed', () => {
    const session = setup()
    const played = playOccupation(session, CARD_ID)
    expect(played.state.players[0]!.houseType).toBe('clay')
    expect(played.state.players[0]!.resources).toMatchObject({ clay: 0, reed: 0 })
    if (played.interaction.stateId !== 'wait' || played.interaction.request.kind !== 'farm-select') {
      throw new Error(`expected the plow selection, got ${JSON.stringify(played.interaction)}`)
    }
    const response = session.commitSelectionChoice(0, { tile: played.interaction.request.farm.selectableTiles[0]! })
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.fields).toHaveLength(1)
    expect(response.state.players[1]!.houseType).toBe('wood')
  })

  it('negative: a three-room house is neither renovated nor plowed', () => {
    const response = playOccupation(setup(player => {
      player.rooms = 3
      player.roomTiles = [...player.roomTiles, { row: 0, col: 1 }]
    }), CARD_ID)
    expect(response.state.players[0]!.occupationPlayed).toContain(CARD_ID)
    expect(response.state.players[0]!.houseType).toBe('wood')
    expect(response.state.players[0]!.fields).toHaveLength(0)
    expect(response.interaction.stateId === 'wait' && response.interaction.request.kind === 'farm-select').toBe(false)
  })
})
