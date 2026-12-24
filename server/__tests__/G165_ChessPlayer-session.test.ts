import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession, revealRoundSpaces } from './_helpers/session-fixtures'

const CARD_ID = 'G165_ChessPlayer'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 7165,
    configure: state => {
      state.round = 1
      revealRoundSpaces(state, 'sheep-market')
      state.actionSpaces.find(space => space.id === 'sheep-market')!.resources.sheep = 1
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

const use = (spaceId: string, configure: (player: PlayerState, state: GameState) => void, actor = 0) => {
  const session = setup((player, state) => {
    state.currentPlayerIndex = actor
    for (const seat of state.players) {
      seat.pastures = [{ id: `pasture-${seat.id}`, tiles: [{ row: 0, col: 4 }], animalType: null, animalCount: 0 }]
    }
    configure(player, state)
  })
  let response = session.takeAction(actor, spaceId)
  expect(response.ok, response.error).toBe(true)
  while (response.interaction.stateId === 'wait' && response.interaction.request.kind === 'animal-reorg') {
    response = session.resolveChoice(response.interaction.playerIndex, 'confirm', { zones: response.interaction.request.zones })
    expect(response.ok, response.error).toBe(true)
  }
  return response
}

describe('G165 Chess Player', () => {
  it.each([
    { space: 'reed-bank', total: { reed: 1, stone: 1, boar: 0 } },
    { space: 'sheep-market', total: { sheep: 1, boar: 1, stone: 0 } },
  ])('positive: the owner using $space collects its goods plus the card goods', ({ space, total }) => {
    const response = use(space, player => { player.occupationPlayed = [CARD_ID] })
    expect(response.state.players[0]!.resources).toMatchObject(total)
    expect(response.state.events.some(event => event.type === 'resource.moved' && event.sourceCardId === CARD_ID)).toBe(true)
  })

  it('negative: another space, an opponent\'s use and the card in hand add nothing', () => {
    const other = use('fishing', player => { player.occupationPlayed = [CARD_ID] })
    expect(other.state.players[0]!.resources).toMatchObject({ food: 1, stone: 0, boar: 0 })

    const opponent = use('reed-bank', player => { player.occupationPlayed = [CARD_ID] }, 1)
    expect(opponent.state.players[1]!.resources).toMatchObject({ reed: 1, stone: 0 })
    expect(opponent.state.players[0]!.resources).toMatchObject({ reed: 0, stone: 0 })

    const inHand = use('reed-bank', player => { player.occupationHand = [CARD_ID] })
    expect(inHand.state.players[0]!.resources).toMatchObject({ reed: 1, stone: 0 })
  })
})
