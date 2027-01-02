import { afterEach, describe, expect, it, vi } from 'vitest'
import { canStartFencing } from '../../shared/actions/effects/fencing'
import { PaymentSolver } from '../../shared/actions/payment'
import { requireActiveCardRegistry } from '../../shared/cards/active-registry'
import { getRegisteredCardListeners } from '../../shared/cards/card-listeners'
import { ensureCardModifiers } from '../../shared/cards/card-modifiers'
import type { ComplexCost, PlayerState } from '../../shared/contract/types'
import { getFarmyardTilePositions, positionKey } from '../../shared/domain/farm'
import { getEnclosingEdges } from '../../shared/domain/farmyard-regions'
import type { GameSession } from '../game/authoritative-session'
import { playOccupation } from './_helpers/card-play-lifecycle'
import { assertRejectedUnchanged } from './_helpers/session-assertions'
import { createWorkSession, revealRoundSpaces } from './_helpers/session-fixtures'
import { accept, endRound, offersCard, ok, playMinor, waiting } from './_helpers/single-card-session'

const HEDGE_KEEPER = 'A088_HedgeKeeper'
const WOOD_PALISADES = 'B030_WoodPalisades'
const CARPENTERS_APPRENTICE = 'C088_CarpentersApprentice'
const BRIAR_HEDGE = 'E016_BriarHedge'
const FIELD_FENCES = 'C016_FieldFences'
const SCORCHED_EARTH = 'G031_ScorchedEarth'
const SAWHORSE = 'H076_Sawhorse'
const FENCE_DEALER = 'F088_FenceDealer'
const STONEPILER = 'F116_Stonepiler'
const MILLWRIGHT = 'D088_Millwright'
const RAMMED_CLAY = 'A016_RammedClay'
const BUILDING_SITE = 'B038_FutureBuildingSite'
const OCCUPATIONS = [HEDGE_KEEPER, CARPENTERS_APPRENTICE, FENCE_DEALER, STONEPILER, MILLWRIGHT]
const sessions: GameSession[] = []
afterEach(() => {
  vi.restoreAllMocks()
  sessions.splice(0).forEach((session) => session.dispose())
})

const setup = (cards: string[], wood: number, configure: (player: PlayerState) => void = () => undefined, season?: 'spring' | 'summer'): GameSession => {
  const session = createWorkSession({
    seed: 7,
    options: { playerCount: 2, enableFarmersOfTheMoor: true, allowIncompleteFarmersOfTheMoorMinorDeal: true, enableThroughTheSeasons: season !== undefined },
    configure(state) {
      if (season) state.throughTheSeasons = { startSeason: 'spring', currentSeason: season }
      state.round = 14
      revealRoundSpaces(state, 'fencing')
      const player = state.players[0]!
      player.minorPlayed = cards.filter((card) => !OCCUPATIONS.includes(card))
      player.occupationPlayed = cards.filter((card) => OCCUPATIONS.includes(card))
      player.farmTerrain = []
      player.fields = [{ row: 1, col: 4, stacks: [] }]
      Object.assign(player.resources, { wood, clay: 0, food: 0 })
      configure(player)
    },
  })
  session.withCtx(() => cards.forEach((card) => ensureCardModifiers(session.state.players[0]!, card)))
  sessions.push(session)
  return session
}

type Tile = [row: number, col: number]

const fencePastures = (player: PlayerState, ...pastures: Tile[][]): void => {
  const areas = pastures.map((tiles) => tiles.map(([row, col]) => ({ row, col })))
  player.pastures = areas.map((tiles, index) => ({ id: `pasture-${index + 1}`, tiles, animalType: null, animalCount: 0 }))
  player.fenceSegments = [...new Set(areas.flatMap((tiles) => getEnclosingEdges(tiles, player)))]
    .map((edge) => ({ edge, type: 'fence', source: { kind: 'own', ownerPlayerId: player.id } }))
}

const turnIntoPalisades = (player: PlayerState, ...edges: string[]): void => {
  for (const segment of player.fenceSegments) if (edges.includes(segment.edge)) segment.type = 'palisade'
}

const extendTo19Spaces = (player: PlayerState): void => {
  player.farmyardExtensions = [[-1, 0], [3, 3]].map(([row, col], index) =>
    ({ id: `extension-${index}`, tiles: [{ row: row!, col: col! }, { row: row!, col: col! + 1 }] }))
}

const plowAllBut = (player: PlayerState, ...tiles: Tile[]): void => {
  const used = new Set([...player.roomTiles, ...tiles.map(([row, col]) => ({ row, col }))].map(positionKey))
  player.fields = getFarmyardTilePositions(player).filter((tile) => !used.has(positionKey(tile))).map((tile) => ({ ...tile, stacks: [] }))
}

const BOTH_CORNERS = ['H-0-0', 'V-0-0', 'H-1-0', 'H-0-4', 'V-0-5', 'H-1-4']

describe('starting a fence action', () => {
  it.each([0, 1])('with %i wood, the 13th and 14th fence pay for the inner edges of two separate corners', (wood) => {
    const session = setup([BRIAR_HEDGE, 'M039_SpecialPasture', CARPENTERS_APPRENTICE], wood,
      (player) => fencePastures(player, [[0, 1]], [[0, 3]]))
    expect(session.getActionAvailability(0).fencing).toBe(true)
    const { requestKey } = waiting(ok(session.takeAction(0, 'fencing')))
    const selection = { edges: BOTH_CORNERS, palisadeEdges: [] }
    expect(session.quoteFenceSelection(0, requestKey!, selection)).toMatchObject({ valid: true, affordable: true, woodCost: 0 })
    const built = session.commitSelectionChoice(0, selection)
    expect(built.ok, built.error).toBe(true)
    expect(built.state.players[0]).toMatchObject({ resources: { wood }, pastures: { length: 4 }, fenceSegments: { length: 14 } })
  })

  describe.each([['spring', true], ['summer', false]] as const)('in %s, with 0 wood and 12 fences built', (season, startable) => {
    const dividePasture = (player: PlayerState): void => {
      fencePastures(player, [[0, 0]], [[0, 3], [0, 4], [1, 3], [1, 4]])
      plowAllBut(player, [0, 0], [0, 3], [0, 4], [1, 3], [1, 4])
    }
    const expectDivided = (session: GameSession): void => {
      const built = session.commitSelectionChoice(0, { edges: ['V-0-4', 'V-1-4', 'H-1-3'], palisadeEdges: [] })
      expect(built.ok, built.error).toBe(true)
      expect(built.state.players[0]).toMatchObject({ resources: { wood: 0 }, pastures: { length: 4 }, fenceSegments: { length: 15 } })
    }

    it(`${startable ? 'offers' : 'does not offer'} the free 15th fence of H076_Sawhorse to divide a pasture`, () => {
      const session = setup([SAWHORSE, 'M039_SpecialPasture', BRIAR_HEDGE], 0, dividePasture, season)
      expect(session.getActionAvailability(0).fencing).toBe(startable)
      expect(session.takeAction(0, 'fencing').ok).toBe(startable)
      if (startable) expectDivided(session)
    })

    it(`${startable ? 'offers' : 'does not offer'} the same division when C016_FieldFences is played`, () => {
      const session = setup([SAWHORSE, 'M039_SpecialPasture'], 0, (player) => {
        dividePasture(player)
        player.minorHand = [FIELD_FENCES]
        player.resources.food = 2
      }, season)
      const played = playMinor(session, FIELD_FENCES)
      expect(offersCard(played, FIELD_FENCES)).toBe(startable)
      if (!startable) return
      accept(session, played)
      expectDivided(session)
    })
  })

  it.each([[0, false], [1, true]])('with %i wood, does not count a new pasture apart from the others as the way to more free fences', (wood, startable) => {
    const session = setup([CARPENTERS_APPRENTICE, SAWHORSE], wood, (player) => {
      fencePastures(player, [[0, 0], [0, 1], [0, 2], [0, 3]])
      plowAllBut(player, [0, 0], [0, 1], [0, 2], [0, 3], [2, 4])
    })
    expect(session.getActionAvailability(0).fencing).toBe(startable)
    expect(session.takeAction(0, 'fencing').ok).toBe(startable)
  })

  it.each([[1, false], [2, false], [3, true]])('with %i wood beside a pasture, needs a new enclosed space', (wood, startable) => {
    const session = setup([], wood, (player) => fencePastures(player, [[0, 1]]))
    expect(session.getActionAvailability(0).fencing).toBe(startable)
  })

  it.each([[5, false], [6, true]])('with %i wood and two fences left, closes the free border with two palisades', (wood, startable) => {
    const session = setup([BRIAR_HEDGE, WOOD_PALISADES], wood, (player) => { player.supplyTokensConsumed = { fence: 13 } })
    expect(session.getActionAvailability(0).fencing).toBe(startable)
    if (!startable) return
    expect(session.takeAction(0, 'fencing').ok).toBe(true)
    const built = session.commitSelectionChoice(0, { edges: ['V-0-4', 'H-1-4'], palisadeEdges: ['H-0-4', 'V-0-5'] })
    expect(built.ok, built.error).toBe(true)
    expect(built.state.players[0]!.resources.wood).toBe(0)
  })

  const canStartOn = (cards: string[], spaces: number, resources: Partial<PlayerState['resources']>): { startable: boolean; prices: number[] } => {
    const session = setup(cards, 0, (player) => {
      if (cards.includes(FIELD_FENCES)) player.cardStates[FIELD_FENCES] = { extraData: { c16Active: true } }
      else player.fields = []
      if (spaces > 15) extendTo19Spaces(player)
      Object.assign(player.resources, resources)
    })
    expect(getFarmyardTilePositions(session.state.players[0])).toHaveLength(spaces)
    const solver = vi.spyOn(PaymentSolver, 'canAffordTypedFlatCost')
    const startable = session.withCtx(() => canStartFencing(session.actionHooks, session.state, session.state.players[0]!))
    return { startable, prices: solver.mock.calls.map(([, cost]) => (cost as ComplexCost).fee?.wood ?? 0) }
  }

  it.each<[string[], number, Partial<PlayerState['resources']>]>([
    [[HEDGE_KEEPER, WOOD_PALISADES], 15, {}], [[BRIAR_HEDGE, WOOD_PALISADES], 15, {}], [[BRIAR_HEDGE, WOOD_PALISADES], 15, { wood: 1 }],
    [[SCORCHED_EARTH, WOOD_PALISADES], 15, { wood: 3 }], [[BRIAR_HEDGE, SAWHORSE, SCORCHED_EARTH, WOOD_PALISADES], 15, {}],
    [[CARPENTERS_APPRENTICE, SAWHORSE, SCORCHED_EARTH, WOOD_PALISADES], 19, { wood: 1 }],
    [[CARPENTERS_APPRENTICE, FENCE_DEALER, BRIAR_HEDGE, WOOD_PALISADES], 19, {}],
    [[FENCE_DEALER, FIELD_FENCES, SCORCHED_EARTH, WOOD_PALISADES], 19, { food: 5 }],
    [[FENCE_DEALER, STONEPILER, MILLWRIGHT, RAMMED_CLAY, BRIAR_HEDGE, WOOD_PALISADES], 19, {}],
    [[FENCE_DEALER, STONEPILER, MILLWRIGHT, RAMMED_CLAY, HEDGE_KEEPER, WOOD_PALISADES], 19, {}],
    [[HEDGE_KEEPER, STONEPILER, MILLWRIGHT, RAMMED_CLAY, SCORCHED_EARTH, WOOD_PALISADES], 19, { wood: 6, clay: 4, stone: 4, grain: 2 }],
  ])('refuses %j on a farm of %i spaces with %j after a few checks of low prices', (cards, spaces, resources) => {
    const { startable, prices } = canStartOn(cards, spaces, resources)
    expect(startable).toBe(false)
    expect(prices.length).toBeLessThan(30)
    expect(Math.max(...prices)).toBeLessThan(16)
  })

  it('finds the first payable layout after a few price checks when fences can be paid in many ways', () => {
    const { startable, prices } = canStartOn([HEDGE_KEEPER, STONEPILER, MILLWRIGHT, RAMMED_CLAY, WOOD_PALISADES, FIELD_FENCES], 19,
      { wood: 6, clay: 4, stone: 4, grain: 2, food: 2 })
    expect(startable).toBe(true)
    expect(prices.length).toBeLessThan(5)
  })

  it('prices no layout with more fences than the action of a card allows', () => {
    const session = setup([BRIAR_HEDGE, WOOD_PALISADES], 3, (player) => {
      extendTo19Spaces(player)
      fencePastures(player, [[0, 4]])
      player.fields = []
    })
    const sizes: number[] = []
    session.withCtx(() => requireActiveCardRegistry('fence prices').registerListener({
      id: 'fence-prices', actions: ['fence'], phases: ['computeCosts'], fenceCostVariesBy: 'count',
      handler: ({ params }) => { sizes.push([params?.newFenceEdges, params?.newPalisadeEdges].flat().length) },
    }))
    const fencePolicy = { pastureBounds: { changedPastures: { min: 1 } }, segmentBounds: { total: { min: 1, max: 2 } }, costPolicy: { fence: { wood: 0 } } }
    expect(session.withCtx(() => canStartFencing(session.actionHooks, session.state, session.state.players[0]!, { fencePolicy }))).toBe(false)
    expect(Math.max(...sizes)).toBeLessThanOrEqual(2)
  })

  describe('at the ends of a pasture in which a space is locked again', () => {
    const cards = [BRIAR_HEDGE, CARPENTERS_APPRENTICE, BUILDING_SITE]
    const lockPastureSpace = (...ends: Tile[]) => (player: PlayerState): void => {
      const pasture: Tile[] = [[0, 1], [0, 2], [0, 3]]
      player.roomTiles.push({ row: 1, col: 1 })
      player.cardStates[BUILDING_SITE] = { extraData: { locked: [{ row: 0, col: 1 }] } }
      plowAllBut(player, ...pasture, ...ends)
      fencePastures(player, pasture)
    }
    const expectBothEnds = (session: GameSession): void => {
      const built = session.commitSelectionChoice(0, { edges: BOTH_CORNERS, palisadeEdges: [] })
      expect(built.ok, built.error).toBe(true)
      expect(built.state.players[0]).toMatchObject({ resources: { wood: 0 }, pastures: { length: 3 }, fenceSegments: { length: 14 } })
    }

    it.each<[string, Tile[], boolean]>([
      ['offers the free 13th and 14th fence when both ends are open', [[0, 0], [0, 4]], true],
      ['offers nothing when one end is open', [[0, 4]], false],
    ])('%s', (_, ends, startable) => {
      const session = setup(cards, 0, lockPastureSpace(...ends))
      expect(session.getActionAvailability(0).fencing).toBe(startable)
      expect(session.takeAction(0, 'fencing').ok).toBe(startable)
      if (startable) expectBothEnds(session)
    })

    it('still builds at both ends after the last wood is discarded', () => {
      const session = setup(cards, 1, lockPastureSpace([0, 0], [0, 4]))
      expect(session.takeAction(0, 'fencing').ok).toBe(true)
      expect(session.takeAnytimeAction(0, 'discard-goods').ok).toBe(true)
      expect(session.commitSelectionChoice(0, { resourceCounts: { wood: 1 } }).ok).toBe(true)
      expectBothEnds(session)
    })
  })

  describe('beside a used space with fences on three sides', () => {
    const surroundMoor = (player: PlayerState): void => {
      player.farmyardSpaceStates = [{ spaceKey: '0-0', sourceCardId: 'G012_EelFarm', kind: 'blocked-farmyard-space', blocksPlacement: true, pastureBorder: true }]
      fencePastures(player, [[0, 1], [1, 1], [2, 1], [2, 2], [2, 3]], [[1, 3]])
      turnIntoPalisades(player, 'H-0-1', 'H-3-1', 'H-3-2', 'H-3-3')
      player.farmTerrain = [{ row: 1, col: 2, kind: 'moor' }, { row: 0, col: 4, kind: 'forest' }]
      player.fields = [[1, 4], [2, 4]].map(([row, col]) => ({ row: row!, col: col!, stacks: [] }))
      player.cardStates[SAWHORSE] = { extraData: { fencesPlaced: 10 } }
    }
    const cards = [CARPENTERS_APPRENTICE, SAWHORSE, WOOD_PALISADES, 'G012_EelFarm']
    const expectFreeFences = (session: GameSession): void => {
      const built = session.commitSelectionChoice(0, { edges: ['V-0-3', 'V-0-4', 'H-0-3', 'H-1-1', 'H-2-1'], palisadeEdges: [] })
      expect(built.ok, built.error).toBe(true)
      expect(built.state.players[0]).toMatchObject({ resources: { wood: 0 }, pastures: { length: 5 }, fenceSegments: { length: 19 } })
    }

    it('offers the last 5 free fences although other layouts of this price would enclose the used space', () => {
      const session = setup(cards, 0, surroundMoor)
      expect(session.getActionAvailability(0).fencing).toBe(true)
      expect(session.takeAction(0, 'fencing').ok).toBe(true)
      expectFreeFences(session)
    })

    it('offers the same layout when C016_FieldFences is played', () => {
      const session = setup(cards, 0, (player) => {
        surroundMoor(player)
        player.minorHand = [FIELD_FENCES]
        player.resources.food = 2
      })
      const played = playMinor(session, FIELD_FENCES)
      expect(offersCard(played, FIELD_FENCES)).toBe(true)
      accept(session, played)
      expectFreeFences(session)
    })
  })

  it('requires a divider to cross the entire pasture and lets the player complete it after rejection', () => {
    const session = setup([], 2, player => fencePastures(player, [[0, 1], [0, 2], [1, 1], [1, 2]]))
    const { requestKey } = waiting(ok(session.takeAction(0, 'fencing')))
    const partial = { edges: ['V-0-2'] }
    expect(session.quoteFenceSelection(0, requestKey!, partial)).toMatchObject({ valid: false, error: 'NO_ENCLOSED_AREA' })
    assertRejectedUnchanged(session, () => session.commitSelectionChoice(0, partial))
    const complete = { edges: ['V-0-2', 'V-1-2'] }
    expect(session.quoteFenceSelection(0, requestKey!, complete)).toMatchObject({ valid: true, woodCost: 2 })
    const built = ok(session.commitSelectionChoice(0, complete))
    expect(built.state.players[0]).toMatchObject({ resources: { wood: 0 }, pastures: { length: 2 }, fenceSegments: { length: 10 } })
  })

  it.each([
    { season: 'spring', startable: true, edges: ['V-1-2', 'V-1-3'] },
    { season: 'spring', startable: true, edges: ['V-1-3', 'V-1-4'] },
    { season: 'summer', startable: false, edges: [] },
  ] as const)('in $season with 0 wood, prices the free 6th fence for divisions ending at marks or fences $edges', ({ season, startable, edges }) => {
    const session = setup([SAWHORSE, SCORCHED_EARTH, 'G012_EelFarm'], 0, (player) => {
      const strip: Tile[] = [[1, 1], [1, 2], [1, 3], [1, 4]]
      const marked: Tile[] = [[0, 1], [0, 2], [0, 3], [2, 1], [2, 2], [2, 3]]
      player.farmyardSpaceStates = marked.map(([row, col]) =>
        ({ spaceKey: `${row}-${col}`, sourceCardId: 'G012_EelFarm', kind: 'blocked-farmyard-space', blocksPlacement: true, pastureBorder: true }))
      plowAllBut(player, ...strip, ...marked)
      fencePastures(player, strip)
      player.cardStates[SAWHORSE] = { extraData: { fencesPlaced: 4 } }
      player.resources.food = 4
    }, season)
    expect(session.getActionAvailability(0).fencing).toBe(startable)
    expect(session.takeAction(0, 'fencing').ok).toBe(startable)
    if (!startable) return
    const built = session.commitSelectionChoice(0, { edges: [...edges], palisadeEdges: [] })
    expect(built.ok, built.error).toBe(true)
    expect(built.state.players[0]).toMatchObject({ resources: { wood: 0, food: 4 }, pastures: { length: 3 }, fenceSegments: { length: 6 } })
  })

  it.each([[4, 2, true], [4, 1, false], [3, 2, false]])('with %i wood and %i food, prices the two palisades around the last space as one new pasture', (wood, food, startable) => {
    const session = setup([SCORCHED_EARTH, WOOD_PALISADES], wood, (player) => {
      fencePastures(player, [[0, 2], [0, 4], [1, 1], [1, 2], [1, 3], [1, 4], [2, 1], [2, 2], [2, 3]], [[0, 0]])
      turnIntoPalisades(player, 'H-0-2', 'H-0-4', 'V-0-5', 'V-1-5', 'H-3-1')
      player.farmTerrain = [{ row: 0, col: 1, kind: 'forest' }, { row: 0, col: 3, kind: 'forest' }]
      player.fields = []
      player.resources.food = food
    })
    expect(session.getActionAvailability(0).fencing).toBe(startable)
    expect(session.takeAction(0, 'fencing').ok).toBe(startable)
    if (!startable) return
    const built = session.commitSelectionChoice(0, { edges: [], palisadeEdges: ['H-3-4', 'V-2-5'] })
    expect(built.ok, built.error).toBe(true)
    expect(built.state.players[0]).toMatchObject({ resources: { wood: 0, food: 0 }, pastures: { length: 3 }, fenceSegments: { length: 22 } })
  })

  it.each([0, 2])('without an open space, divides a pasture for free fences without food (%i food)', food => {
    const session = setup([SCORCHED_EARTH], 5, (player) => {
      fencePastures(player, [[0, 0], [0, 1]])
      plowAllBut(player, [0, 0], [0, 1])
      player.resources.food = food
    })
    const fencePolicy = { segmentBounds: { total: { min: 1, max: 3 } }, costPolicy: { fence: { wood: 0 } } }
    expect(session.getActionAvailability(0).fencing).toBe(true)
    expect(session.withCtx(() => canStartFencing(session.actionHooks, session.state, session.state.players[0]!, { fencePolicy }))).toBe(true)
  })

  it.each([false, true])('finds a four-way split without food even if an extension is too expensive (size bound: %s)', bounded => {
    const session = setup([SCORCHED_EARTH], 4, player => {
      const square: Tile[] = [[0, 1], [0, 2], [1, 1], [1, 2]]
      fencePastures(player, square)
      plowAllBut(player, ...square, [0, 3], [1, 3])
    })
    const fencePolicy = {
      segmentBounds: { fence: { min: 4, max: 4 } },
      pastureBounds: bounded ? { newPastureSize: { max: 2 } } : undefined,
    }
    expect(session.withCtx(() => canStartFencing(session.actionHooks, session.state, session.state.players[0]!, { fencePolicy }))).toBe(true)
    const { requestKey } = waiting(ok(session.takeAction(0, 'fencing')))
    const selection = { edges: ['V-0-2', 'V-1-2', 'H-1-1', 'H-1-2'] }
    expect(session.quoteFenceSelection(0, requestKey!, selection)).toMatchObject({ valid: true, affordable: true, woodCost: 4 })
    const built = ok(session.commitSelectionChoice(0, selection))
    expect(built.state.players[0]).toMatchObject({ resources: { wood: 0, food: 0 }, pastures: { length: 4 } })
  })

  it.each([true, false])('G151 needs both a division and an extension to build four fences (extension available: %s)', canExtend => {
    const card = 'G151_BuildingPlanner'
    const session = createWorkSession({ configure(state) {
      state.round = 7
      const player = state.players[0]!
      player.occupationHand = [card]
      Object.assign(player.resources, { wood: 3, food: 10 })
      fencePastures(player, [[0, 1], [0, 2]])
      const open: Tile[] = canExtend ? [[0, 3]] : []
      plowAllBut(player, [0, 1], [0, 2], ...open)
    } })
    sessions.push(session)
    expect(playOccupation(session, card).state.players[0]!.occupationPlayed).toContain(card)
    const next = endRound(session, ({ request, playerIndex }) => {
      if (request.kind === 'farm-select') {
        expect(canExtend).toBe(true)
        return session.commitSelectionChoice(playerIndex, { edges: ['V-0-2', 'H-0-3', 'H-1-3', 'V-0-4'] })
      }
      if (request.kind !== 'select-trigger' && request.kind !== 'choice') return
      const offer = request.options.find(option => option.sourceCard === card && !option.disabled)
      return offer && session.resolveChoice(playerIndex, offer.value)
    })
    expect(next.state.round).toBe(8)
    expect(next.state.players[0]).toMatchObject({
      resources: { wood: canExtend ? 0 : 3 }, pastures: { length: canExtend ? 3 : 1 }, fenceSegments: { length: canExtend ? 10 : 6 },
    })
  })

  it('refuses a rebuild of at least 12 fences whose new pasture cannot be paid', () => {
    const session = setup([SCORCHED_EARTH], 0)
    const fencePolicy = { allowedSegmentTypes: ['fence'], segmentBounds: { fence: { min: 12, max: 15 } }, costPolicy: { fence: { wood: 0 } } }
    expect(session.withCtx(() => canStartFencing(session.actionHooks, session.state, session.state.players[0]!, { fencePolicy }))).toBe(false)
  })
})

it('every card that changes the price of fences declares what the change depends on', () => {
  const session = setup([], 0)
  const undeclared = session.withCtx(() => getRegisteredCardListeners()).filter(({ actions, phases, fenceCostVariesBy }) =>
    phases?.includes('computeCosts') && (!actions || actions.includes('fence')) && !fenceCostVariesBy)
  expect(undeclared.map(({ id }) => id)).toEqual([])
})
