import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession, revealRoundSpaces } from './_helpers/session-fixtures'

const CARD_ID = 'G066_Bonanza'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 7066,
    configure: state => {
      state.round = 10
      revealRoundSpaces(state, 'western-quarry', 'eastern-quarry')
      for (const id of ['western-quarry', 'eastern-quarry']) state.actionSpaces.find(space => space.id === id)!.resources.stone = 1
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

const use = (spaceId: string, configure: (player: PlayerState, state: GameState) => void, actor = 0) => {
  const response = setup((player, state) => {
    state.currentPlayerIndex = actor
    configure(player, state)
  }).takeAction(actor, spaceId)
  expect(response.ok, response.error).toBe(true)
  return response
}

describe('G066 Bonanza', () => {
  it.each([
    { space: 'western-quarry', total: { stone: 1, grain: 1 } },
    { space: 'eastern-quarry', total: { stone: 1, grain: 1 } },
  ])('positive: the owner using $space collects its goods plus the card goods', ({ space, total }) => {
    const response = use(space, player => { player.minorPlayed = [CARD_ID] })
    expect(response.state.players[0]!.resources).toMatchObject(total)
    expect(response.state.events.some(event => event.type === 'resource.moved' && event.sourceCardId === CARD_ID)).toBe(true)
  })

  it('negative: another space, an opponent\'s use and the card in hand add nothing', () => {
    const other = use('clay-pit', player => { player.minorPlayed = [CARD_ID] })
    expect(other.state.players[0]!.resources).toMatchObject({ clay: 1, grain: 0 })

    const opponent = use('western-quarry', player => { player.minorPlayed = [CARD_ID] }, 1)
    expect(opponent.state.players[1]!.resources).toMatchObject({ stone: 1, grain: 0 })
    expect(opponent.state.players[0]!.resources).toMatchObject({ stone: 0, grain: 0 })

    const inHand = use('western-quarry', player => { player.minorHand = [CARD_ID] })
    expect(inHand.state.players[0]!.resources).toMatchObject({ stone: 1, grain: 0 })
  })
})
