import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import type { InitialStateOptions } from '../../shared/session/state-bootstrap'
import { getLogicalFields } from '../../shared/cards/helpers/card-field'
import { eventsToLogEntries } from '../../shared/events/log-mapper'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { createWorkSession, forkSession, revealRoundSpaces } from './_helpers/session-fixtures'

const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const moor: InitialStateOptions = {
  enableFarmersOfTheMoor: true,
  allowIncompleteFarmersOfTheMoorMinorDeal: true,
}

const game = (configure: (state: GameState, player: PlayerState) => void, options: InitialStateOptions = {}) => {
  const session = createWorkSession({
    options: { enableIrrigation: true, ...options },
    configure: state => {
      for (const player of state.players) {
        player.resources.food = 20
        if (state.enableFarmersOfTheMoor) player.resources.fuel = 20
        if (player.farmTerrain) player.farmTerrain = []
      }
      configure(state, state.players[0]!)
    },
  })
  sessions.push(session)
  return session
}

const field = (row: number, col: number, stacks: PlayerState['fields'][number]['stacks'] = [], food?: number) =>
  ({ row, col, stacks, ...(food ? { food } : {}) })

const fence = (player: PlayerState, edges: string[]) => {
  player.fenceSegments.push(...edges.map(edge => ({
    edge, type: 'fence' as const, source: { kind: 'own' as const, ownerPlayerId: player.id },
  })))
}

const answerHarvest = (session: GameSession, started = session.performRoundEnd()): SessionResponse => {
  let response = started
  for (let step = 0; step < 20; step += 1) {
    expect(response.ok, response.error).toBe(true)
    if (response.interaction.stateId !== 'wait') return response
    const { request, playerIndex } = response.interaction
    if (request.kind === 'animal-reorg') return response
    if (request.kind === 'feed') response = session.resolveChoice(playerIndex, 'confirm', { selections: [] })
    else if (request.kind === 'heating') response = session.resolveChoice(playerIndex, 'confirm', { fuelUsed: request.required, selections: [] })
    else if (request.kind === 'choice') response = session.resolveChoice(playerIndex, '__skip__')
    else throw new Error(`Unexpected harvest interaction: ${request.kind}`)
  }
  throw new Error('The harvest did not finish')
}

const harvestRound = (state: GameState, round = 4) => {
  state.round = round
  state.players.forEach(player => markAllWorkersUsed(state, player))
}

const sowable = (response: SessionResponse) => {
  expect(response.ok, response.error).toBe(true)
  if (response.interaction.stateId !== 'wait' || response.interaction.request.kind !== 'farm-select'
    || response.interaction.request.farm.farmType !== 'sow') throw new Error('expected a sow selection')
  return response.interaction.request.farm.selectableFields.map(({ tile }) => `${tile.row}-${tile.col}`)
}

const openSow = (session: GameSession): SessionResponse => {
  const response = session.takeAction(0, 'grain-utilization')
  if (response.interaction.stateId === 'wait' && response.interaction.request.kind === 'choice') {
    const sow = response.interaction.request.options.find(option => option.value.includes('sow') || option.labelKey === 'actions.sow.name')
    if (sow) return session.resolveChoice(0, sow.value)
  }
  return response
}

const sowGame = (configure: (player: PlayerState) => void, options?: InitialStateOptions) => game((state, player) => {
  revealRoundSpaces(state, 'grain-utilization')
  Object.assign(player.resources, { grain: 4, vegetable: 2 })
  configure(player)
}, options)

describe.each([
  ['Irrigation alone', {}],
  ['Irrigation with Farmers of the Moor', moor],
] satisfies [string, InitialStateOptions][])('sowing and harvesting: %s', (_name, options) => {
  it('sows only on fields with water and places 1 food for each water side', () => {
    const session = sowGame(player => {
      player.fields = [field(0, 1), field(0, 4), field(1, 4)]
      player.canals = ['H-1-4', 'V-0-4']
    }, options)
    expect(sowable(openSow(session))).toEqual(['0-4', '1-4'])
    const dry = forkSession(session)
    sessions.push(dry)
    expect(dry.commitSelectionChoice(0, { crops: [{ row: 0, col: 1, crop: 'grain' }] }))
      .toMatchObject({ ok: false })
    const sown = session.commitSelectionChoice(0, { crops: [
      { row: 0, col: 4, crop: 'grain' }, { row: 1, col: 4, crop: 'vegetable' },
    ] })
    expect(sown.ok, sown.error).toBe(true)
    expect(session.state.players[0]!.fields).toEqual([
      field(0, 1),
      field(0, 4, [{ kind: 'grain', remaining: 3 }], 3),
      field(1, 4, [{ kind: 'vegetable', remaining: 2 }], 2),
    ])
    expect(session.state.players[0]!.resources.food).toBe(20)
    const restored = forkSession(session)
    sessions.push(restored)
    expect(restored.state.players[0]!.fields).toEqual(session.state.players[0]!.fields)
  })

  it('collects 1 crop and 1 food from each field, and all food with the last crop', () => {
    const session = game((state, player) => {
      harvestRound(state)
      player.fields = [
        field(0, 4, [{ kind: 'grain', remaining: 3 }], 3),
        field(1, 4, [{ kind: 'vegetable', remaining: 1 }], 4),
        field(2, 1, [{ kind: 'grain', remaining: 2 }], 1),
      ]
    }, options)
    answerHarvest(session)
    const [player] = session.state.players
    expect(player!.fields).toEqual([
      field(0, 4, [{ kind: 'grain', remaining: 2 }], 2),
      field(1, 4),
      field(2, 1, [{ kind: 'grain', remaining: 1 }]),
    ])
    expect(player!.resources).toMatchObject({ grain: 2, vegetable: 1, food: 20 + 1 + 4 + 1 - 4 })
    const rows = eventsToLogEntries(session.state.events, { playerNames: {} })
      .filter(entry => entry.key === 'log.reapDetail').map(entry => entry.params?.resources)
    expect(rows).toEqual([{ grain: 1, food: 1 }, { vegetable: 1, food: 4 }, { grain: 1, food: 1 }])
  })
})

describe('food on fields', () => {
  it('places no food with a good that is not a crop', () => {
    const session = sowGame(player => {
      player.occupationPlayed = ['G116_VineyardLabor']
      player.fields = [field(0, 4), field(1, 4)]
      player.canals = ['H-1-4']
    })
    openSow(session)
    const sown = session.commitSelectionChoice(0, { crops: [{ row: 0, col: 4, crop: 'wood' }, { row: 1, col: 4, crop: 'grain' }] })
    expect(sown.ok, sown.error).toBe(true)
    expect(session.state.players[0]!.fields).toEqual([
      field(0, 4, [{ kind: 'wood', remaining: 3 }]),
      field(1, 4, [{ kind: 'grain', remaining: 3 }], 2),
    ])
  })

  it('sows on cards without water and places no food there', () => {
    const session = sowGame(player => {
      player.minorPlayed = ['B068_Beanfield']
      player.fields = [field(0, 1)]
    })
    const response = openSow(session)
    const [tile] = sowable(response)
    expect(tile).toMatch(/^-1-/)
    const col = Number(tile!.slice(3))
    expect(session.commitSelectionChoice(0, { crops: [{ row: -1, col, crop: 'vegetable' }] }).ok).toBe(true)
    expect(session.state.players[0]!.resources).toMatchObject({ vegetable: 1, food: 20 })
  })

  it('moves the food to the supply when a card takes the last crop', () => {
    const session = game((state, player) => {
      state.round = 5
      state.players.forEach(entry => markAllWorkersUsed(state, entry))
      player.minorPlayed = ['A070_LiftingMachine']
      player.fields = [field(0, 4, [{ kind: 'vegetable', remaining: 1 }], 3)]
    })
    let response = session.performRoundEnd()
    expect(response.ok, response.error).toBe(true)
    if (response.interaction.stateId === 'wait' && response.interaction.request.kind === 'choice') {
      response = session.resolveChoice(0, response.interaction.request.options.find(option => option.value !== '__skip__')!.value)
      expect(response.ok, response.error).toBe(true)
    }
    response = session.commitSelectionChoice(0, { positions: [{ row: 0, col: 4 }] })
    expect(response.ok, response.error).toBe(true)
    expect(session.state.players[0]).toMatchObject({ fields: [field(0, 4)], resources: { vegetable: 1, food: 23 } })
  })

  it('plays a game without Irrigation as before', () => {
    const session = createWorkSession({ configure: state => {
      const [player] = state.players
      revealRoundSpaces(state, 'grain-utilization')
      player!.resources.grain = 1
      player!.fields = [field(0, 1)]
    } })
    sessions.push(session)
    expect(sowable(openSow(session))).toEqual(['0-1'])
    expect(session.commitSelectionChoice(0, { crops: [{ row: 0, col: 1, crop: 'grain' }] }).ok).toBe(true)
    expect(session.state.players[0]!.fields).toEqual([field(0, 1, [{ kind: 'grain', remaining: 3 }])])
  })
})

const PASTURES = {
  wet: { tiles: [{ row: 0, col: 3 }, { row: 0, col: 4 }], edges: ['H-0-3', 'H-0-4', 'H-1-3', 'H-1-4', 'V-0-3', 'V-0-5'] },
  dry: { tiles: [{ row: 2, col: 1 }, { row: 2, col: 2 }], edges: ['H-2-1', 'H-2-2', 'H-3-1', 'H-3-2', 'V-2-1', 'V-2-3'] },
} as const

const enclose = (player: PlayerState, id: keyof typeof PASTURES, animalType: 'sheep' | 'boar' | 'cattle' | 'horse' | null, animalCount: number) => {
  player.pastures.push({ id, tiles: PASTURES[id].tiles.map(tile => ({ ...tile })), animalType, animalCount })
  fence(player, [...PASTURES[id].edges])
  if (animalType) player.resources[animalType] = (player.resources[animalType] ?? 0) + animalCount
}

const zones = (session: GameSession, counts: Record<string, [NonNullable<PlayerState['pastures'][number]['animalType']>, number]>) =>
  session.resolveChoice(0, 'confirm', { zones: Object.entries(counts).map(([id, [animalType, animalCount]]) =>
    ({ id, zoneType: id.startsWith('house') ? 'house' : 'pasture', animalType, animalCount })) })

const promptTrigger = (response: SessionResponse) =>
  response.interaction.stateId === 'wait' && response.interaction.request.kind === 'animal-reorg'
    ? { playerIndex: response.interaction.playerIndex, trigger: response.interaction.promptParams?.trigger }
    : null

describe.each([
  ['Irrigation alone', {}, 'cattle'],
  ['Irrigation with Farmers of the Moor', moor, 'horse'],
] satisfies [string, InitialStateOptions, 'cattle' | 'horse'][])('breeding: %s', (_name, options, animal) => {
  it('gives 1 newborn for each pair, up to the number of canals next to the pasture', () => {
    const born = (count: number, canals: string[]) => {
      const session = game((state, player) => {
        harvestRound(state)
        player.canals = canals
        player.stableTiles = [{ row: 0, col: 3 }, { row: 0, col: 4 }]
        enclose(player, 'wet', animal, count)
      }, options)
      answerHarvest(session)
      return session.state.harvestBreedSummary?.p1?.resources[animal]
    }
    expect([born(1, []), born(2, []), born(4, []), born(4, ['H-1-4']), born(6, ['H-1-4', 'V-0-4'])]).toEqual([undefined, 1, 1, 2, 3])
  })

  it('does not breed animals in a pasture without water, a stable or the house', () => {
    const session = game((state, player) => {
      harvestRound(state)
      player.stableTiles = [{ row: 1, col: 4 }]
      player.stableAnimals = { '1-4': { animalType: animal, animalCount: 1 } }
      player.houseAnimals = { '2-0': animal }
      player.resources[animal] = 2
      enclose(player, 'dry', 'sheep', 2)
    }, options)
    const response = answerHarvest(session)
    expect(response.interaction.stateId).toBe('idle')
    expect(session.state.players[0]!.resources).toMatchObject({ sheep: 2, [animal]: 2 })
  })

  it('asks to move animals before breeding only when that can add a newborn', () => {
    const session = game((state, player) => {
      harvestRound(state)
      enclose(player, 'wet', null, 0)
      enclose(player, 'dry', animal, 3)
    }, options)
    expect(promptTrigger(answerHarvest(session))).toEqual({ playerIndex: 0, trigger: 'harvest-breed' })
    const fork = forkSession(session)
    sessions.push(fork)
    const moved = zones(fork, { wet: [animal, 3] })
    expect(moved.ok, moved.error).toBe(true)
    expect(fork.state.harvestBreedSummary?.p1?.resources).toEqual({ [animal]: 1 })
    const placed = zones(fork, { wet: [animal, 2], dry: [animal, 2] })
    expect(placed.ok, placed.error).toBe(true)
    expect(fork.state.players[0]!.resources[animal]).toBe(4)

    const stayed = zones(session, { dry: [animal, 3] })
    expect(stayed.ok, stayed.error).toBe(true)
    expect(stayed.interaction.stateId).toBe('idle')
    expect(session.state.players[0]!.resources[animal]).toBe(3)
  })
})

describe('fields that are not ordinary field tiles', () => {
  it.each([
    ['beside the river', [{ row: 0, col: 3 }, { row: 0, col: 4 }], [], 1],
    ['with a canal through it', [{ row: 0, col: 2 }, { row: 0, col: 3 }], ['H-1-4', 'V-0-4', 'H-1-3', 'V-0-3'], 3],
  ])('sows in a pasture %s with B072_LoveforAgriculture', (_place, tiles, canals, food) => {
    const session = sowGame(player => {
      player.minorPlayed = ['B072_LoveforAgriculture']
      player.canals = canals
      player.pastures.push({ id: 'pasture', tiles, animalType: null, animalCount: 0 })
    })
    const [first] = tiles
    expect(sowable(openSow(session))).toEqual([`${first!.row}-${first!.col}`])
    const sown = session.commitSelectionChoice(0, { crops: [{ ...first!, crop: 'grain' }] })
    expect(sown.ok, sown.error).toBe(true)
    const planted = [field(first!.row, first!.col, [{ kind: 'grain', remaining: 3 }], food)]
    expect(session.state.players[0]!.cardStates.B072_LoveforAgriculture?.extraData?.farmyardFields).toEqual(planted)
    for (const viewer of ['p1', 'p2']) {
      expect(session.buildSyncPayload(sown, [viewer]).state.players[0]!.cardStatePresentation.B072_LoveforAgriculture?.farmyardCrops)
        .toEqual(planted)
    }
  })

  it.each([
    [[], 2],
    [['H-1-4', 'V-0-4'], 6],
  ])('counts the water of the whole B072_LoveforAgriculture pasture when H065_Scarecrow sows there again (canals %j)', (canals, food) => {
    const session = sowGame(player => {
      player.minorPlayed = ['B072_LoveforAgriculture', 'H065_Scarecrow']
      Object.assign(player.resources, { grain: 2, vegetable: 0, wood: 1 })
      player.canals = canals
      enclose(player, 'wet', null, 0)
    })
    openSow(session)
    const sown = session.commitSelectionChoice(0, { crops: [{ row: 0, col: 3, crop: 'grain' }] })
    if (sown.interaction.stateId !== 'wait' || sown.interaction.request.kind !== 'choice') throw new Error('expected the Scarecrow offer')
    const again = session.resolveChoice(0, sown.interaction.request.options.find(({ value }) => value !== '__skip__')!.value)
    expect(again.ok, again.error).toBe(true)
    expect(again.interaction.stateId).not.toBe('engine-blocked')
    expect(session.state.players[0]!.resources).toMatchObject({ grain: 0, wood: 0, food: 20 })
    expect(getLogicalFields(session.state.players[0]!)).toEqual([
      expect.objectContaining({ row: 0, col: 3, stacks: [{ kind: 'grain', remaining: 6 }], food }),
    ])
  })

  it('cannot start sowing with only a dry pasture for B072_LoveforAgriculture', () => {
    const session = sowGame(player => {
      player.minorPlayed = ['B072_LoveforAgriculture']
      player.pastures.push({ id: 'pasture', tiles: [{ row: 0, col: 1 }, { row: 0, col: 2 }], animalType: null, animalCount: 0 })
    })
    expect(session.takeAction(0, 'grain-utilization').ok).toBe(false)
  })

  it.each([
    ['M111_NoTillFarming', 'grain', moor],
    ['H118_LandscapeArchitect', 'wood', {}],
  ] satisfies [string, 'grain' | 'wood', InitialStateOptions][])('lets %s plant %s on a dry space that is not a field', (card, crop, options) => {
    const session = sowGame(player => {
      if (card.startsWith('H')) player.occupationPlayed = [card]
      else player.minorPlayed = [card]
      player.fields = [field(0, 1)]
      player.resources.wood = 1
    }, options)
    const offered = sowable(openSow(session))
    expect(offered).toContain('0-2')
    expect(offered).not.toContain('0-1')
    const planted = session.commitSelectionChoice(0, { crops: [{ row: 0, col: 2, crop }] })
    expect(planted.ok, planted.error).toBe(true)
    expect(session.state.players[0]!.farmyardSpaceStates)
      .toEqual([expect.objectContaining({ spaceKey: '0-2', sourceCardId: card, crop: { kind: crop, remaining: 3 } })])
    expect(session.state.players[0]!.resources.food).toBe(20)
  })

  it('needs water on a farmyard extension above the farm', () => {
    const extended = (canals: string[]) => sowGame(player => {
      player.minorPlayed = ['M050_FarmExtension']
      player.farmyardExtensions = [{ id: 'extension', sourceCardId: 'M050_FarmExtension', tiles: [{ row: -1, col: 1 }, { row: -1, col: 2 }] }]
      player.fields = [field(-1, 1)]
      player.canals = canals
    }, moor)
    expect(extended([]).takeAction(0, 'grain-utilization').ok).toBe(false)
    const session = extended(['H-0-4', 'H-0-3', 'H-0-2', 'H-0-1'])
    expect(sowable(openSow(session))).toEqual(['-1-1'])
    expect(session.commitSelectionChoice(0, { crops: [{ row: -1, col: 1, crop: 'grain' }] }).ok).toBe(true)
    expect(session.state.players[0]!.fields).toEqual([field(-1, 1, [{ kind: 'grain', remaining: 3 }], 1)])
  })
})

describe('cards that count or discard the goods on a field', () => {
  const vegetable = (remaining: number) => [{ kind: 'vegetable' as const, remaining }]
  const grain = (remaining: number) => [{ kind: 'grain' as const, remaining }]
  const anytimeIds = (session: GameSession) => session.getState().interaction.anytimeActions.map(({ id }) => id)

  it.each([[1, { food: 1, sheep: 1 }], [0, { food: 1, sheep: 0 }]])(
    'counts harvested food for G167_BargainingHarvester (%i food on the field)', (food, gained) => {
      const session = game((state, player) => {
        harvestRound(state)
        player.occupationPlayed = ['G167_BargainingHarvester']
        player.fields = [field(1, 4, grain(3), food)]
      })
      let response = answerHarvest(session)
      if (response.interaction.stateId === 'wait' && response.interaction.request.kind === 'animal-reorg') {
        response = session.resolveChoice(0, 'confirm', { zones: response.interaction.request.zones })
        answerHarvest(session, response)
      }
      expect(session.state.players[0]!.resources).toMatchObject({ grain: 1, sheep: gained.sheep, food: 20 + gained.food - 4 })
    })

  it.each([[1, true], [0, false]])('counts harvested food for CWM078_FarmSchool (%i food on the field)', (food, offered) => {
    const session = game((state, player) => {
      harvestRound(state)
      player.minorPlayed = ['CWM078_FarmSchool']
      player.occupationHand = ['A110_Roughcaster']
      player.fields = [field(1, 4, grain(3), food)]
    })
    const response = session.performRoundEnd()
    expect(response.ok, response.error).toBe(true)
    const options = response.interaction.stateId === 'wait' && response.interaction.request.kind === 'choice'
      ? response.interaction.request.options.map(({ value }) => value) : []
    expect(options.includes('action-occupation-0')).toBe(offered)
    if (!offered) return
    const played = session.resolveChoice(0, 'action-occupation-0')
    expect(played.ok, played.error).toBe(true)
    expect(session.state.players[0]!.occupationPlayed).toEqual(['A110_Roughcaster'])
    expect(session.state.players[0]!.resources.food).toBe(20 + 1 - 2 - 4)
  })

  it.each([[4, 2], [3, 0]])('counts food for D032_WoodRake (3 grain and %i food)', (food, points) => {
    const session = game((state, player) => {
      harvestRound(state, 14)
      player.minorPlayed = ['D032_WoodRake']
      player.fields = [field(0, 4, grain(3), food)]
    })
    expect(answerHarvest(session).interaction.stateId).toBe('gameover')
    expect(session.state.players[0]!.cardStates.D032_WoodRake?.counters?.bonusVp ?? 0).toBe(points)
  })

  it.each([[1, 1], [0, 2]])('lets C008_PlantFertilizer grow only a field with exactly 1 good (%i food)', (food, remaining) => {
    const session = game((_state, player) => {
      player.minorHand = ['C008_PlantFertilizer']
      player.fields = [field(0, 4, vegetable(1), food)]
    })
    let response = session.takeAction(0, 'meeting-place')
    while (response.interaction.stateId === 'wait' && response.interaction.request.kind === 'choice') {
      expect(response.ok, response.error).toBe(true)
      const { options } = response.interaction.request
      const next = options.find(({ value }) => value === 'C008_PlantFertilizer') ?? options.find(({ value }) => value !== '__skip__')
      response = session.resolveChoice(0, next!.value)
    }
    expect(session.state.players[0]!.fields).toEqual([field(0, 4, vegetable(remaining), food)])
  })

  it.each([[2, false], [1, true]])('offers D071_Changeover only for a field left with exactly 1 good (%i food before the harvest)', (food, offered) => {
    const session = game((state, player) => {
      harvestRound(state)
      player.minorPlayed = ['D071_Changeover']
      player.fields = [field(0, 4, vegetable(2), food)]
    })
    answerHarvest(session)
    expect(anytimeIds(session).includes('D71-changeover-anytime')).toBe(offered)
  })

  it('discards the food with the crops for C018_RollOverPlow', () => {
    const session = game((_state, player) => {
      player.minorPlayed = ['C018_RollOverPlow']
      player.fields = [field(0, 4, vegetable(2), 2), field(0, 2, grain(1)), field(0, 3, grain(1))]
    })
    expect(session.takeAnytimeAction(0, 'C18-roll-over-plow-anytime').ok).toBe(true)
    const discarded = session.commitSelectionChoice(0, { positions: [{ row: 0, col: 4 }] })
    expect(discarded.ok, discarded.error).toBe(true)
    expect(session.state.players[0]!.fields.find(({ col }) => col === 4)).toEqual(field(0, 4))
    expect(session.state.players[0]!.resources).toMatchObject({ vegetable: 0, food: 20 })
    expect(eventsToLogEntries(session.state.events, { playerNames: {} }))
      .toContainEqual(expect.objectContaining({ key: 'log.discardGoods', params: expect.objectContaining({ resources: { food: 2 } }) }))
  })

  it('loses the food with the crops for H002_HouseExtension', () => {
    const session = game((_state, player) => {
      player.houseType = 'stone'
      player.minorHand = ['H002_HouseExtension']
      player.resources.stone = 1
      player.fields = [field(1, 1, vegetable(2), 1)]
    })
    let response = session.takeAction(0, 'meeting-place')
    while (response.interaction.stateId === 'wait' && response.interaction.request.kind === 'choice') {
      expect(response.ok, response.error).toBe(true)
      const { options } = response.interaction.request
      const next = options.find(({ value }) => value === 'H002_HouseExtension') ?? options.find(({ value }) => value !== '__skip__')
      response = session.resolveChoice(0, next!.value)
    }
    response = session.commitSelectionChoice(0, { positions: [{ row: 1, col: 1 }] })
    expect(response.ok, response.error).toBe(true)
    expect(session.state.players[0]).toMatchObject({ rooms: 3, fields: [], resources: { vegetable: 0, food: 20 } })
  })

  it('takes the food from a field whose grain E112_GrainThief leaves there', () => {
    const session = game((state, player) => {
      harvestRound(state)
      player.occupationPlayed = ['E112_GrainThief']
      player.fields = [field(0, 4, grain(3), 2)]
    })
    let response = session.performRoundEnd()
    for (let step = 0; step < 10 && response.interaction.stateId === 'wait'; step += 1) {
      const { request, playerIndex } = response.interaction
      if (request.kind === 'feed') response = session.resolveChoice(playerIndex, 'confirm', { selections: [] })
      else if (request.kind === 'selection') response = session.commitSelectionChoice(playerIndex, { positions: [{ row: 0, col: 4 }] })
      else if (request.kind === 'choice') response = session.resolveChoice(playerIndex, request.options.find(({ value }) => value !== '__skip__')!.value)
      else throw new Error(`unexpected ${request.kind}`)
      expect(response.ok, response.error).toBe(true)
    }
    expect(session.state.players[0]).toMatchObject({ fields: [field(0, 4, grain(3), 1)], resources: { grain: 1, food: 20 + 1 - 4 } })
  })
})

describe('fields that give only their food in the harvest', () => {
  const leaveGrain = (food: number) => {
    const session = game((state, player) => {
      harvestRound(state)
      player.occupationPlayed = ['E112_GrainThief']
      player.minorPlayed = ['D063_Lynchet', 'D071_Changeover']
      player.canals = ['H-1-4', 'H-1-3', 'H-1-2', 'H-1-1']
      player.fields = [field(1, 1, [{ kind: 'grain', remaining: 1 }], food)]
    })
    let response = session.performRoundEnd()
    for (let step = 0; step < 10 && response.interaction.stateId === 'wait'; step += 1) {
      const { request, playerIndex } = response.interaction
      if (request.kind === 'feed') response = session.resolveChoice(playerIndex, 'confirm', { selections: [] })
      else if (request.kind === 'selection') response = session.commitSelectionChoice(playerIndex, { positions: [{ row: 1, col: 1 }] })
      else if (request.kind === 'choice') response = session.resolveChoice(playerIndex, request.options[0]!.value)
      else throw new Error(`unexpected ${request.kind}`)
      expect(response.ok, response.error).toBe(true)
    }
    return {
      fields: session.state.players[0]!.fields,
      resources: session.state.players[0]!.resources,
      changeover: session.getState().interaction.anytimeActions.some(({ id }) => id === 'D71-changeover-anytime'),
    }
  }

  it('counts such a field as harvested for D063_Lynchet and D071_Changeover', () => {
    expect(leaveGrain(1)).toMatchObject({
      fields: [field(1, 1, [{ kind: 'grain', remaining: 1 }])],
      resources: { grain: 1, food: 20 + 1 + 1 - 4 },
      changeover: true,
    })
  })

  it('does not count a field that gives nothing', () => {
    expect(leaveGrain(0)).toMatchObject({ resources: { grain: 1, food: 20 - 4 }, changeover: false })
  })
})

describe('breeding with other effects', () => {
  it.each([
    [['H011_ShepherdsPipe'], 'harvest-breed'],
    [[], 'anytime'],
  ])('knows the extra room for sheep in a pasture (%j)', (minorPlayed, trigger) => {
    const session = game((state, player) => {
      harvestRound(state)
      player.minorPlayed = minorPlayed
      player.canals = ['H-1-4']
      player.pastures.push({ id: 'corner', tiles: [{ row: 0, col: 4 }], animalType: 'sheep', animalCount: 2 })
      fence(player, ['H-0-4', 'H-1-4', 'V-0-4', 'V-0-5'])
      player.houseAnimals = { '2-0': 'sheep' }
      player.stableTiles = [{ row: 1, col: 2 }]
      player.stableAnimals = { '1-2': { animalType: 'sheep', animalCount: 1 } }
      player.resources.sheep = 4
    })
    expect(promptTrigger(answerHarvest(session))?.trigger).toBe(trigger)
  })


  it('lets a player move animals at any time while that helps breeding', () => {
    const session = game((_state, player) => {
      enclose(player, 'wet', null, 0)
      enclose(player, 'dry', 'sheep', 2)
    })
    const offered = () => session.getState().interaction.anytimeActions.some(action => action.id === 'rearrange-animals')
    expect(offered()).toBe(true)
    const opened = session.takeAnytimeAction(0, 'rearrange-animals')
    expect(promptTrigger(opened)).toEqual({ playerIndex: 0, trigger: 'anytime' })
    const moved = zones(session, { wet: ['sheep', 2] })
    expect(moved.ok, moved.error).toBe(true)
    expect(moved.interaction.stateId).toBe('idle')
    expect(offered()).toBe(false)
    expect(session.takeAction(0, 'day-laborer').ok).toBe(true)
  })

  it('lets a player move animals for a later breeding action, not only for the harvest', () => {
    const session = game((state, player) => {
      state.throughTheSeasons = { startSeason: 'spring', currentSeason: 'spring' }
      player.minorPlayed = ['E084_DollysMother']
      enclose(player, 'wet', 'sheep', 1)
      player.houseAnimals = { '2-0': 'sheep' }
      player.resources.sheep = 2
    }, { enableThroughTheSeasons: true })
    const fork = forkSession(session)
    sessions.push(fork)
    expect(fork.takeAction(0, 'season-spring-animal-and-fruit').ok).toBe(false)
    expect(promptTrigger(session.takeAnytimeAction(0, 'rearrange-animals'))).toEqual({ playerIndex: 0, trigger: 'anytime' })
    expect(zones(session, { wet: ['sheep', 2] }).ok).toBe(true)
    const bred = session.takeAction(0, 'season-spring-animal-and-fruit')
    expect(bred.ok, bred.error).toBe(true)
    expect(zones(session, { wet: ['sheep', 2], 'house:2-0': ['sheep', 1] }).ok).toBe(true)
    expect(session.state.players[0]!.resources.sheep).toBe(3)
  })

  it('does not ask to fill the only pasture that E036_HerbalGarden keeps empty', () => {
    const prompt = (dryPasture: boolean) => {
      const session = game((state, player) => {
        harvestRound(state)
        player.minorPlayed = ['E036_HerbalGarden']
        enclose(player, 'wet', null, 0)
        if (dryPasture) return enclose(player, 'dry', 'sheep', 2)
        player.houseAnimals = { '2-0': 'sheep' }
        player.stableTiles = [{ row: 1, col: 2 }]
        player.stableAnimals = { '1-2': { animalType: 'sheep', animalCount: 1 } }
        player.resources.sheep = 2
      })
      return promptTrigger(answerHarvest(session))
    }
    expect(prompt(true)).toEqual({ playerIndex: 0, trigger: 'harvest-breed' })
    expect(prompt(false)).toBeNull()
  })

  it('offers C071_Slurry a card field while every field tile is dry', () => {
    const session = game((state, player) => {
      harvestRound(state)
      player.minorPlayed = ['C071_Slurry', 'B068_Beanfield']
      player.resources.vegetable = 1
      player.fields = [field(2, 1)]
      player.stableTiles = [{ row: 0, col: 3 }]
      enclose(player, 'wet', 'sheep', 2)
      player.pastures.push({ id: 'boar', tiles: [{ row: 1, col: 4 }], animalType: 'boar', animalCount: 2 })
      player.stableTiles.push({ row: 1, col: 4 })
      fence(player, ['V-1-4', 'V-1-5', 'H-2-4'])
      player.resources.boar = 2
    })
    answerHarvest(session)
    const offered = zones(session, { wet: ['sheep', 3], boar: ['boar', 3] })
    expect(offered.ok, offered.error).toBe(true)
    expect(offered.interaction).toMatchObject({ playerIndex: 0, sourceCard: 'C071_Slurry' })
  })

  it('breeds a card action only from pastures with water', () => {
    const bred = (pasture: keyof typeof PASTURES) => {
      const session = game((state, player) => {
        state.round = 5
        state.players.forEach(entry => markAllWorkersUsed(state, entry))
        player.occupationPlayed = ['D167_PureBreeder']
        enclose(player, 'wet', pasture === 'wet' ? 'sheep' : null, pasture === 'wet' ? 2 : 0)
        enclose(player, 'dry', pasture === 'dry' ? 'sheep' : null, pasture === 'dry' ? 2 : 0)
      })
      let response = session.performRoundEnd()
      const cards: (string | undefined)[] = []
      while (response.interaction.stateId === 'wait' && response.interaction.request.kind === 'choice') {
        cards.push(response.interaction.sourceCard)
        response = session.resolveChoice(0, response.interaction.request.options.find(option => option.value !== '__skip__')!.value)
        expect(response.ok, response.error).toBe(true)
      }
      if (promptTrigger(response)) expect(zones(session, { [pasture]: ['sheep', 3] }).ok).toBe(true)
      return { cards, sheep: session.state.players[0]!.resources.sheep }
    }
    expect(bred('wet')).toEqual({ cards: ['D167_PureBreeder'], sheep: 3 })
    expect(bred('dry')).toEqual({ cards: [], sheep: 2 })
  })

  it("breeds a lone sheep in a pasture with Dolly's Mother, but not the sheep on the card", () => {
    const born = (inPasture: number) => {
      const session = game((state, player) => {
        harvestRound(state)
        player.minorPlayed = ['E084_DollysMother']
        enclose(player, 'wet', inPasture ? 'sheep' : null, inPasture)
        if (!inPasture) {
          player.resources.sheep = 1
          player.cardStates.E084_DollysMother = { extraData: { animalType: 'sheep', animalCounts: { sheep: 1 } } }
        }
      })
      const response = answerHarvest(session)
      return { born: session.state.harvestBreedSummary?.p1?.resources.sheep ?? 0, prompt: promptTrigger(response)?.trigger ?? null }
    }
    expect(born(1)).toEqual({ born: 1, prompt: 'anytime' })
    expect(born(0)).toEqual({ born: 0, prompt: 'harvest-breed' })
  })

  it('keeps every parent of a larger litter off the cooking menu', () => {
    const session = game((state, player) => {
      harvestRound(state)
      player.canals = ['H-1-4']
      player.stableTiles = [{ row: 0, col: 3 }]
      player.improvements = ['Major_Fireplace1']
      state.availableMajorImprovements = state.availableMajorImprovements.filter(id => id !== 'Major_Fireplace1')
      enclose(player, 'wet', 'sheep', 5)
    })
    answerHarvest(session)
    expect(session.state.harvestBirths?.p1).toMatchObject({ parents: { sheep: 4 }, newborns: { sheep: 2 } })
    const placed = zones(session, { wet: ['sheep', 5] })
    expect(placed.ok, placed.error).toBe(true)
    expect(session.state.players[0]!.resources.sheep).toBe(5)
  })
})
