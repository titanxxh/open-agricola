import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession, revealRoundSpaces } from './_helpers/session-fixtures'

const CARD_ID = 'G120_CoalMiner'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 7120,
    configure: state => {
      state.round = 5
      revealRoundSpaces(state, 'western-quarry')
      state.actionSpaces.find(space => space.id === 'western-quarry')!.resources.stone = 2
      state.actionSpaces.find(space => space.id === 'clay-pit')!.resources.clay = 2
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        Object.assign(player.resources, { wood: 0, clay: 0, stone: 0 })
      }
      configure(state.players[0]!, state)
    },
  })
  sessions.push(session)
  return session
}

describe('G120 Coal Miner', () => {
  it('positive: using a stone accumulation space also gives one wood and one clay', () => {
    const response = setup(player => { player.occupationPlayed = [CARD_ID] }).takeAction(0, 'western-quarry')
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources).toMatchObject({ stone: 2, wood: 1, clay: 1 })
    expect(response.state.events.some(event => event.type === 'resource.moved' && event.sourceCardId === CARD_ID)).toBe(true)
  })

  it('negative: a clay accumulation space, an opponent\'s quarry use and the card in hand give nothing', () => {
    const clay = setup(player => { player.occupationPlayed = [CARD_ID] }).takeAction(0, 'clay-pit')
    expect(clay.ok, clay.error).toBe(true)
    expect(clay.state.players[0]!.resources).toMatchObject({ clay: 2, wood: 0 })

    const opponent = setup((player, state) => {
      player.occupationPlayed = [CARD_ID]
      state.currentPlayerIndex = 1
    }).takeAction(1, 'western-quarry')
    expect(opponent.ok, opponent.error).toBe(true)
    expect(opponent.state.players[1]!.resources).toMatchObject({ stone: 2, wood: 0, clay: 0 })
    expect(opponent.state.players[0]!.resources).toMatchObject({ wood: 0, clay: 0 })

    const inHand = setup(player => { player.occupationHand = [CARD_ID] }).takeAction(0, 'western-quarry')
    expect(inHand.ok, inHand.error).toBe(true)
    expect(inHand.state.players[0]!.resources).toMatchObject({ stone: 2, wood: 0, clay: 0 })
  })
})
