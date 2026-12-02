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

// Two three-space pastures over rows 0-1, columns 2-4, built from 13 ordinary fences: two fences remain,
// so (2,4) needs V-2-4 as a fence and the border edges H-3-4 and V-2-5 as Wood Palisades.
const nearlyOutOfFences = (wood: number) => (state: GameState) => {
  const player = state.players[0]!
  player.minorPlayed = ['B030_WoodPalisades']
  player.resources.wood = wood
  player.pastures = [
    { id: 'top', tiles: [{ row: 0, col: 2 }, { row: 0, col: 3 }, { row: 0, col: 4 }], animalType: null, animalCount: 0 },
    { id: 'middle', tiles: [{ row: 1, col: 2 }, { row: 1, col: 3 }, { row: 1, col: 4 }], animalType: null, animalCount: 0 },
  ]
  player.fenceSegments = ownFences(player, [
    'H-0-2', 'H-0-3', 'H-0-4', 'H-1-2', 'H-1-3', 'H-1-4', 'H-2-2', 'H-2-3', 'H-2-4', 'V-0-2', 'V-1-2', 'V-0-5', 'V-1-5',
  ])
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
    ['the only fences left are the three Fence Dealer withholds', (state: GameState) => {
      const player = state.players[0]!
      // Eight fences consumed for good and four built leave three, all withheld: (2,3) needs three new fences.
      player.occupationPlayed = ['CWM021_FenceDealer']
      player.supplyTokensConsumed = { fence: 8 }
      player.pastures = [{ id: 'old', tiles: [{ row: 2, col: 4 }], animalType: null, animalCount: 0 }]
      player.fenceSegments = ownFences(player, ['H-2-4', 'H-3-4', 'V-2-4', 'V-2-5'])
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

  it('counts Wood Palisades and their wood when only they complete the pasture', () => {
    const session = setup(nearlyOutOfFences(4))
    expect(offeredMinors(session)).toContain(CARD)
    const bought = session.resolveChoice(0, CARD)
    expect(bought.ok, bought.error).toBe(true)
    const fenced = session.commitSelectionChoice(0, { edges: ['V-2-4'], palisadeEdges: ['H-3-4', 'V-2-5'] })
    expect(fenced.ok, fenced.error).toBe(true)
    const owner = fenced.state.players[0]!
    expect(owner.pastures).toHaveLength(3)
    expect(owner.pastures).toEqual(expect.arrayContaining([expect.objectContaining({ tiles: [{ row: 2, col: 4 }] })]))
  })

  it('lets a palisade play through without pricing it; when the wood is short the fence blocks until undo', () => {
    // Accepted difference (#2075): Admission does not price palisades, so this play reaches engine-blocked.
    const session = setup(nearlyOutOfFences(0))
    expect(offeredMinors(session)).toContain(CARD)
    const bought = session.resolveChoice(0, CARD)
    expect(bought.ok, bought.error).toBe(true)
    expect(bought.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'engine-blocked' } })
    const undone = session.undoAction()
    expect(undone.ok, undone.error).toBe(true)
    const owner = undone.state.players[0]!
    expect(owner.minorHand).toContain(CARD)
    expect(owner.resources.food).toBe(2)
    expect(undone.state.players[1]!.minorHand).not.toContain(CARD)
  })

  // One six-space pasture over rows 0-1, columns 2-4 from 10 fences; the other 5 sit on Ash Trees,
  // so the ordinary supply is empty and (2,4) needs H-3-4, V-2-4 and V-2-5 from the card.
  const ashTreesHoldTheRest = (stored: number) => (state: GameState) => {
    const player = state.players[0]!
    player.minorPlayed = ['E074_AshTrees']
    player.cardStates = { E074_AshTrees: { counters: { fences: stored } } }
    player.pastures = [{
      id: 'big', tiles: [0, 1].flatMap((row) => [2, 3, 4].map((col) => ({ row, col }))), animalType: null, animalCount: 0,
    }]
    player.fenceSegments = ownFences(player, ['H-0-2', 'H-0-3', 'H-0-4', 'H-2-2', 'H-2-3', 'H-2-4', 'V-0-2', 'V-1-2', 'V-0-5', 'V-1-5'])
  }
  const cornerEdges = ['H-3-4', 'V-2-4', 'V-2-5']

  it.each([
    ['skips the Ash Trees choice', () => '__skip__'],
    ['takes one fence from Ash Trees', (options: string[]) => options[0]!],
  ])('fences with the fences held on Ash Trees when the player %s', (_label, pick) => {
    const session = setup(ashTreesHoldTheRest(5))
    expect(offeredMinors(session)).toContain(CARD)
    const bought = session.resolveChoice(0, CARD)
    expect(bought.ok, bought.error).toBe(true)
    expect(bought.interaction).toMatchObject({ stateId: 'wait', sourceCard: 'E074_AshTrees', request: { kind: 'choice' } })
    const [owner, left] = bought.state.players
    expect(owner!.resources.food).toBe(0)
    expect(owner!.minorHand).not.toContain(CARD)
    expect(left!.minorHand).toContain(CARD)

    const options = sessionOptions(bought).map((option) => option.value)
    expect(options).toContain('__skip__')
    const chosen = session.resolveChoice(0, pick(options.filter((value) => value !== '__skip__')))
    expect(chosen.ok, chosen.error).toBe(true)
    expect(chosen.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'farm-select' } })
    const requestKey = chosen.interaction.stateId === 'wait' ? chosen.interaction.requestKey : ''
    expect(session.quoteFenceSelection(0, requestKey, { edges: cornerEdges })).toMatchObject({ woodCost: 0, valid: true })

    const fenced = session.commitSelectionChoice(0, { edges: cornerEdges })
    expect(fenced.ok, fenced.error).toBe(true)
    const player = fenced.state.players[0]!
    expect(player.pastures).toHaveLength(2)
    expect(player.pastures).toEqual(expect.arrayContaining([expect.objectContaining({ tiles: [{ row: 2, col: 4 }] })]))
    expect(player.cardStates.E074_AshTrees?.counters?.fences).toBe(2)
    expect(player.resources.wood).toBe(0)
  })

  it('is not offered when the ordinary supply and Ash Trees together cannot close the space', () => {
    // Two fences on the card and three consumed for good: the ordinary supply is empty and only two fences remain.
    const session = setup((state) => {
      ashTreesHoldTheRest(2)(state)
      state.players[0]!.supplyTokensConsumed = { fence: 3 }
    })
    const offered = offeredMinors(session)
    expect(offered).toEqual(expect.arrayContaining([OTHER_MINOR, THIRD_MINOR]))
    expect(offered).not.toContain(CARD)
    const owner = session.getState().state.players[0]!
    expect(owner.minorHand).toContain(CARD)
    expect(owner.resources.food).toBe(2)
    expect(owner.cardStates.E074_AshTrees?.counters?.fences).toBe(2)
  })
})
