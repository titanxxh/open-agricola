import { afterEach, describe, expect, it } from 'vitest'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { getFarmyardTilePositions, positionKey } from '../../shared/domain/farmyard-geometry'
import { assertRejectedUnchanged } from './_helpers/session-assertions'
import { cardSession, disposeCardSessions, offers as sessionOptions, ok } from './_helpers/single-card-session'

const CARD = 'C001_Overhaul'
const FOUR = ['H-0-1', 'H-1-1', 'V-0-1', 'V-0-2']
const FIVE = [...FOUR, 'H-0-2']
const SEVEN = [...FIVE, 'H-1-2', 'V-0-3']
const SIX = SEVEN.filter(edge => edge !== 'V-0-2')

const eelFarmBorder = () => ({
  spaceKey: '0-2', sourceCardId: 'G012_EelFarm', kind: 'blocked-farmyard-space' as const, blocksPlacement: true, pastureBorder: true,
})

afterEach(disposeCardSessions)

const overhaulMenu = (configure: (player: PlayerState, state: GameState) => void = () => {}) => {
  const session = cardSession({ round: 9 }, (player, state) => {
    player.minorHand = [CARD, 'A030_BakingSheet', 'A006_StorageBarn']
    player.occupationPlayed = ['A116_WoodCutter', 'A103_Portmonger']
    player.resources.wood = 1
    player.pastures = [{ id: 'old', tiles: [{ row: 0, col: 1 }], animalType: null, animalCount: 0 }]
    player.fenceSegments = FIVE.map(edge => ({ edge, type: 'fence', source: { kind: 'own', ownerPlayerId: player.id } }))
    const used = new Set([...player.roomTiles.map(positionKey), '0-1', '0-2'])
    player.fields = getFarmyardTilePositions(player).filter(tile => !used.has(positionKey(tile)))
      .map(tile => ({ ...tile, stacks: [] }))
    configure(player, state)
  })
  let response = ok(session.takeAction(0, 'meeting-place'))
  const branch = sessionOptions(response).find(option => option.value.startsWith('action-improvement-'))
  if (branch) response = ok(session.resolveChoice(0, branch.value))
  return { session, offers: sessionOptions(response).map(option => option.value) }
}

describe('Overhaul checks reconstruction before charging, passing or razing', () => {
  it.each([
    { wood: 1, food: 0, payable: false },
    { wood: 1, food: 1, payable: false },
    { wood: 1, food: 2, payable: true },
    { wood: 0, food: 2, payable: false },
    { wood: 0, food: 3, payable: true },
  ])('reserves the Scorched Earth fee with $wood wood and $food food', ({ wood, food, payable }) => {
    const { session, offers } = overhaulMenu(player => {
      player.minorPlayed = ['G031_ScorchedEarth']
      player.fenceSegments = player.fenceSegments.slice(0, 4)
      if (!wood) player.occupationPlayed.push('CWM011_Contractor')
      Object.assign(player.resources, { wood, food })
    })
    expect(offers).toContain('A030_BakingSheet')
    if (!payable) {
      expect(offers).not.toContain(CARD)
      assertRejectedUnchanged(session, () => session.resolveChoice(0, CARD))
      const [owner, left] = session.getState().state.players
      expect(owner!.resources).toMatchObject({ wood, food })
      expect(owner!.minorHand).toContain(CARD)
      expect(left!.minorHand).not.toContain(CARD)
      expect(owner!.fenceSegments.map(segment => segment.edge)).toEqual(FOUR)
      return
    }
    expect(offers).toContain(CARD)
    const bought = ok(session.resolveChoice(0, CARD))
    expect(bought.state.players[0]!.resources).toMatchObject({ wood: 0, food: 2 })
    expect(bought.state.players[1]!.minorHand).toContain(CARD)
    const rebuilt = ok(session.commitSelectionChoice(0, { edges: FOUR })).state.players[0]!
    expect(rebuilt.resources).toMatchObject({ wood: 0, food: 0 })
    expect(rebuilt.pastures).toHaveLength(1)
  })

  it('needs no food when rebuilding only the Eel Farm border of a pasture that stays closed', () => {
    const { session, offers } = overhaulMenu((player, state) => {
      player.minorPlayed = ['G012_EelFarm', 'G031_ScorchedEarth']
      player.farmyardSpaceStates = [eelFarmBorder()]
      player.fenceSegments = FOUR.map(edge => ({
        edge, type: 'fence',
        source: edge === 'V-0-2'
          ? { kind: 'own', ownerPlayerId: player.id }
          : { kind: 'borrowed', ownerPlayerId: state.players[1]!.id },
      }))
    })
    expect(offers).toContain(CARD)
    const bought = ok(session.resolveChoice(0, CARD))
    expect(bought.state.players[0]!.fenceSegments).toHaveLength(3)
    const rebuilt = ok(session.commitSelectionChoice(0, { edges: ['V-0-2'] })).state.players[0]!
    expect(rebuilt.resources.food).toBe(0)
    expect(rebuilt.pastures).toHaveLength(1)
    expect(rebuilt.fenceSegments).toHaveLength(4)
  })

  it.each([
    ['the only open space can use just four fences', (player: PlayerState) => {
      player.fields.push({ row: 0, col: 2, stacks: [] })
    }],
    ['the sixth fence is withheld by Fence Dealer', (player: PlayerState) => {
      player.occupationPlayed.push('CWM021_FenceDealer')
      player.supplyTokensConsumed = { fence: 7 }
    }],
    ['the only affordable layout cannot house both species', (player: PlayerState) => {
      player.supplyTokensConsumed = { fence: 9 }
      Object.assign(player.resources, { sheep: 2, boar: 2 })
    }],
  ] as const)('keeps the card in hand when %s', (_, configure) => {
    const { session, offers } = overhaulMenu(configure)
    expect(offers).toContain('A030_BakingSheet')
    expect(offers).not.toContain(CARD)
    assertRejectedUnchanged(session, () => session.resolveChoice(0, CARD))
    const [owner, left] = session.getState().state.players
    expect(owner!.minorHand).toContain(CARD)
    expect(left!.minorHand).not.toContain(CARD)
    expect(owner!.resources.wood).toBe(1)
    expect(owner!.fenceSegments.map(segment => segment.edge)).toEqual(FIVE)
  })

  it.each([SIX, SEVEN].map(edges => ({ count: edges.length, edges })))('can rebuild $count fences instead of the original five', ({ edges }) => {
    const { session, offers } = overhaulMenu()
    expect(offers).toContain(CARD)
    const bought = ok(session.resolveChoice(0, CARD))
    expect(bought.state.players[0]!.resources.wood).toBe(0)
    expect(bought.state.players[1]!.minorHand).toContain(CARD)
    expect(bought.state.players[0]!.fenceSegments).toHaveLength(0)
    assertRejectedUnchanged(session, () => session.commitSelectionChoice(0, { edges: FIVE }))
    const rebuilt = ok(session.commitSelectionChoice(0, { edges })).state.players[0]!
    expect(rebuilt.fenceSegments).toHaveLength(edges.length)
    expect(rebuilt.pastures).toHaveLength(edges.length === 6 ? 1 : 2)
  })

  it('replaces a stray fourth fence with a physical fence along the only Eel Farm border', () => {
    const { session, offers } = overhaulMenu(player => {
      player.minorPlayed = ['G012_EelFarm']
      player.farmyardSpaceStates = [eelFarmBorder()]
      player.fenceSegments = player.fenceSegments.filter(segment => segment.edge !== 'V-0-2')
    })
    expect(offers).toContain(CARD)
    ok(session.resolveChoice(0, CARD))
    const rebuilt = ok(session.commitSelectionChoice(0, { edges: FOUR })).state.players[0]!
    expect(rebuilt.fenceSegments.map(segment => segment.edge)).toEqual(FOUR)
    expect(rebuilt.pastures).toHaveLength(1)
  })

  it('tries a different nine-fence split when the stable must be in the larger pasture', () => {
    const outline = ['H-0-1', 'H-0-2', 'H-0-3', 'H-1-1', 'H-1-2', 'H-1-3', 'V-0-1', 'V-0-4']
    const { session, offers } = overhaulMenu(player => {
      player.fields = player.fields.filter(tile => positionKey(tile) !== '0-3')
      player.stableTiles = [{ row: 0, col: 1 }]
      player.resources.sheep = 10
      player.pastures = [{ id: 'old', tiles: [1, 2, 3].map(col => ({ row: 0, col })), animalType: 'sheep', animalCount: 10 }]
      player.fenceSegments = [...outline, 'H-0-4'].map(edge => ({ edge, type: 'fence' }))
      player.supplyTokensConsumed = { fence: 6 }
    })
    expect(offers).toContain(CARD)
    const bought = ok(session.resolveChoice(0, CARD))
    expect(bought.interaction).toMatchObject({ request: { kind: 'farm-select' } })
    const rejected = assertRejectedUnchanged(session, () => session.commitSelectionChoice(0, { edges: [...outline, 'V-0-2'] }))
    expect(rejected.error).toBe('ANIMAL_CAPACITY_INSUFFICIENT')
    const rebuilt = ok(session.commitSelectionChoice(0, { edges: [...outline, 'V-0-3'] })).state.players[0]!
    expect(rebuilt.pastures.map(pasture => pasture.animalCount)).toEqual([8, 2])
    expect(rebuilt.resources.sheep).toBe(10)
  })

  it('counts the place offered by another player’s Night Pasture during reconstruction', () => {
    const { session, offers } = overhaulMenu((player, state) => {
      state.players[1]!.minorPlayed = ['M033_NightPasture']
      player.supplyTokensConsumed = { fence: 9 }
      Object.assign(player.resources, { sheep: 2, boar: 2 })
    })
    expect(offers).toContain(CARD)
    ok(session.resolveChoice(0, CARD))
    const rebuilt = ok(session.commitSelectionChoice(0, { edges: SIX })).state.players[0]!
    expect(rebuilt.pastures).toHaveLength(1)
    expect(rebuilt.resources).toMatchObject({ sheep: 2, boar: 2 })
  })

  it('uses Ash Trees to reach the only layout that houses both species', () => {
    const { session, offers } = overhaulMenu(player => {
      player.supplyTokensConsumed = { fence: 8 }
      player.minorPlayed = ['E074_AshTrees']
      player.cardStates.E074_AshTrees = { counters: { fences: 1 } }
      Object.assign(player.resources, { sheep: 2, boar: 2 })
    })
    expect(offers).toContain(CARD)
    const bought = ok(session.resolveChoice(0, CARD))
    expect(bought.interaction).toMatchObject({ sourceCard: 'E074_AshTrees' })
    ok(session.resolveChoice(0, '__skip__'))
    assertRejectedUnchanged(session, () => session.commitSelectionChoice(0, { edges: SIX }))
    const rebuilt = ok(session.commitSelectionChoice(0, { edges: SEVEN })).state.players[0]!
    expect(rebuilt.cardStates.E074_AshTrees?.counters?.fences).toBe(0)
    expect(rebuilt.resources).toMatchObject({ sheep: 2, boar: 2 })
    expect(rebuilt.pastures).toHaveLength(2)
  })
})
