import { afterEach, describe, expect, it } from 'vitest'
import type { GameState } from '../../shared/contract/types'
import type { GameSession } from '../game/authoritative-session'
import { sessionOptions } from './_helpers/card-regression-session'
import { createWorkSession } from './_helpers/session-fixtures'

const CARD = 'B002_MiniPasture'
const OTHER_MINOR = 'A030_BakingSheet'
const THIRD_MINOR = 'A006_StorageBarn'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach((session) => session.dispose()))

const ownFences = (player: GameState['players'][number], edges: string[]) =>
  edges.map((edge) => ({ edge, type: 'fence' as const, source: { kind: 'own' as const, ownerPlayerId: player.id } }))

function setup(configure: (state: GameState) => void = () => {}) {
  const session = createWorkSession({
    seed: 4242,
    configure: (state) => {
      state.round = 14
      for (const player of state.players) Object.assign(player.resources, { food: 2, wood: 0 })
      // Two other playable minors keep the menu from taking a sole remaining offer by itself.
      state.players[0]!.minorHand = [CARD, OTHER_MINOR, THIRD_MINOR]
      configure(state)
    },
  })
  sessions.push(session)
  return session
}

function offeredMinors(session: GameSession): string[] {
  let response = session.takeAction(0, 'meeting-place')
  expect(response.ok, response.error).toBe(true)
  for (let step = 0; step < 5; step += 1) {
    const improvement = sessionOptions(response).find((option) => option.value.startsWith('action-improvement-'))
    if (!improvement) break
    response = session.resolveChoice(0, improvement.value)
    expect(response.ok, response.error).toBe(true)
  }
  return sessionOptions(response).map((option) => option.value)
}

describe('B002_MiniPasture admission', () => {
  it('is offered when a new one-space pasture can be fenced', () => {
    const session = setup()
    expect(offeredMinors(session)).toEqual(expect.arrayContaining([CARD, OTHER_MINOR, THIRD_MINOR]))
  })

  it.each([
    ['the fence supply is used up', (state: GameState) => { state.players[0]!.supplyTokensConsumed = { fence: 15 } }],
    ['every space that could join the existing pasture is used', (state: GameState) => {
      const player = state.players[0]!
      // Pasture (2,4) in the corner; (1,3), (1,4) and (2,3) share an edge or corner with it and hold rooms.
      player.pastures = [{ id: 'old', tiles: [{ row: 2, col: 4 }], animalType: null, animalCount: 0 }]
      player.fenceSegments = ownFences(player, ['H-2-4', 'H-3-4', 'V-2-4', 'V-2-5'])
      player.roomTiles = [
        { row: 2, col: 0 }, { row: 1, col: 0 }, { row: 2, col: 1 }, { row: 2, col: 2 },
        { row: 2, col: 3 }, { row: 1, col: 3 }, { row: 1, col: 4 },
      ]
      player.rooms = player.roomTiles.length
    }],
  ])('is not offered when %s, and stays in hand with the food unpaid', (_label, configure) => {
    const session = setup(configure)
    const offered = offeredMinors(session)
    expect(offered).toEqual(expect.arrayContaining([OTHER_MINOR, THIRD_MINOR]))
    expect(offered).not.toContain(CARD)
    const [owner, left] = session.getState().state.players
    expect(owner!.minorHand).toContain(CARD)
    expect(left!.minorHand).not.toContain(CARD)
    expect(owner!.resources.food).toBe(2)
  })
})
