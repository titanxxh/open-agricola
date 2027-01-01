import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { Field, GameState, PlayerState } from '../../shared/contract/types'
import type { InitialStateOptions } from '../../shared/session/state-bootstrap'
import { computeScores } from '../../shared/domain/scoring'
import { countFieldTileGroups } from '../../shared/domain/field-tiles'
import { getMoorToFieldTiles } from '../../shared/moor/terrain-flow'
import { answerHarvest, createIrrigationGame, enterHarvestRound, irrigationVariants, moorOptions, playFromHand } from './_helpers/irrigation-fixtures'
import { forkSession, revealRoundSpaces } from './_helpers/session-fixtures'

const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const game = (configure: (state: GameState, player: PlayerState) => void, options: InitialStateOptions = {}) => {
  const session = createIrrigationGame(configure, options)
  sessions.push(session)
  return session
}
const field = (row: number, col: number, stacks: Field['stacks'] = []): Field => ({ row, col, stacks })
const first = (session: GameSession) => session.state.players[0]!
const ok = (response: SessionResponse) => {
  expect(response.ok, response.error).toBe(true)
  return response
}
const farmOf = (response: SessionResponse) => {
  if (response.interaction.stateId !== 'wait' || response.interaction.request.kind !== 'farm-select') throw new Error(JSON.stringify(response.interaction))
  return response.interaction.request.farm
}
const sowable = (response: SessionResponse) => {
  const farm = farmOf(response)
  if (farm.farmType !== 'sow') throw new Error(farm.farmType)
  return Object.fromEntries(farm.selectableFields.map(({ tile, allowedCrops }) => [`${tile.row}-${tile.col}`, allowedCrops]))
}
const openSow = (session: GameSession) => {
  const response = ok(session.takeAction(0, 'grain-utilization'))
  if (response.interaction.stateId !== 'wait' || response.interaction.request.kind !== 'choice') return response
  return ok(session.resolveChoice(0, response.interaction.request.options.find(({ value }) => value.includes('sow'))!.value))
}
const bonus = (session: GameSession, cardId: string) => session.withCtx(() => computeScores(session.state))
  .find(({ playerId }) => playerId === first(session).id)!.categories.find(({ key }) => key === 'cardBonusVp')
  ?.entries.reduce((sum, entry) => sum + ('cardId' in entry && entry.cardId === cardId ? entry.score : 0), 0)
const category = (session: GameSession, key: string) => session.withCtx(() => computeScores(session.state))
  .find(({ playerId }) => playerId === first(session).id)!.categories.find(entry => entry.key === key)

describe.each(irrigationVariants)('W089 Fertile Soil: %s', (_name, options) => {
  const sow = (zone: 'minorPlayed' | 'minorHand') => game((state, player) => {
    revealRoundSpaces(state, 'grain-utilization')
    player[zone] = ['W089_FertileSoil']
    player.fields = [field(0, 2), field(0, 4)]
    player.resources.grain = 2
  }, options)

  it('positive: sows a dry field tile, which gets no food', () => {
    const session = sow('minorPlayed')
    expect(Object.keys(sowable(openSow(session)))).toEqual(['0-2', '0-4'])
    const restored = forkSession(session)
    sessions.push(restored)
    for (const entry of [session, restored]) {
      ok(entry.commitSelectionChoice(0, { crops: [{ row: 0, col: 2, crop: 'grain' }, { row: 0, col: 4, crop: 'grain' }] }))
      expect(first(entry).fields).toEqual([
        field(0, 2, [{ kind: 'grain', remaining: 3 }]), { ...field(0, 4, [{ kind: 'grain', remaining: 3 }]), food: 1 },
      ])
    }
  })

  it('negative: the card in the hand leaves the dry tile closed', () => {
    const session = sow('minorHand')
    expect(Object.keys(sowable(openSow(session)))).toEqual(['0-4'])
    expect(session.commitSelectionChoice(0, { crops: [{ row: 0, col: 2, crop: 'grain' }] })).toMatchObject({ ok: false, error: 'NO_WATER' })
  })

  it('negative: a dry pasture that B072_LoveforAgriculture sows is no field tile', () => {
    const session = game((state, player) => {
      revealRoundSpaces(state, 'grain-utilization')
      player.minorPlayed = ['W089_FertileSoil', 'B072_LoveforAgriculture']
      player.fields = [field(0, 4)]
      player.pastures = [{ id: 'p', tiles: [{ row: 0, col: 2 }], animalType: null, animalCount: 0 }]
      player.fenceSegments = ['H-0-2', 'H-1-2', 'V-0-2', 'V-0-3'].map(edge => ({ edge, type: 'fence', source: { kind: 'own', ownerPlayerId: player.id } }))
      player.resources.grain = 1
    }, options)
    expect(Object.keys(sowable(openSow(session)))).toEqual(['0-4'])
  })
})

describe.each(irrigationVariants)("W057 Surveyor's Chain: %s", (_name, options) => {
  const plow = (zone: 'minorPlayed' | 'minorHand') => {
    const session = game((_state, player) => {
      player[zone] = ['W057_SurveyorsChain']
      player.fields = [field(0, 1)]
    }, options)
    const farm = farmOf(ok(session.takeAction(0, 'farmland')))
    if (farm.farmType !== 'plow') throw new Error(farm.farmType)
    return { session, tiles: farm.selectableTiles.map(({ row, col }) => `${row}-${col}`) }
  }

  it('positive: plows a watered space away from the other fields', () => {
    const { session, tiles } = plow('minorPlayed')
    expect(tiles).toEqual(['0-0', '0-2', '0-4', '1-1', '1-4', '2-4'])
    ok(session.commitSelectionChoice(0, { tile: { row: 2, col: 4 } }))
    expect(first(session).fields.map(({ row, col }) => [row, col])).toEqual([[0, 1], [2, 4]])
    expect(bonus(session, 'W057_SurveyorsChain')).toBe(2)
  })

  it('negative: a dry space still needs a neighbour, and the card in the hand changes nothing', () => {
    const { session } = plow('minorPlayed')
    expect(session.commitSelectionChoice(0, { tile: { row: 2, col: 2 } })).toMatchObject({ ok: false, error: 'NOT_ADJACENT' })
    expect(plow('minorHand').tiles).toEqual(['0-0', '0-2', '1-1'])
  })

  it.each([[true, 'minorPlayed'], [false, 'minorHand']] as const)('lets F020_IronPlow plow two separate watered spaces: %s', (offered, zone) => {
    const session = game((_state, player) => {
      player[zone] = ['W057_SurveyorsChain']
      player.minorPlayed.push('F020_IronPlow')
      player.fields = [field(0, 0)]
      const free = new Set(['0-0', '1-0', '2-0', '0-4', '2-4'])
      player.stableTiles = [0, 1, 2].flatMap(row => [0, 1, 2, 3, 4].map(col => ({ row, col }))).filter(({ row, col }) => !free.has(`${row}-${col}`))
    }, options)
    const response = session.takeAction(0, 'farmland')
    const plow = response.interaction.stateId === 'wait' && response.interaction.request.kind === 'choice'
      ? response.interaction.request.options.find(option => JSON.stringify(option).includes('F020_IronPlow')) : undefined
    expect(plow !== undefined).toBe(offered)
    if (!plow) return
    ok(session.resolveChoice(0, plow.value))
    ok(session.commitSelectionChoice(0, { tile: { row: 0, col: 4 } }))
    ok(session.commitSelectionChoice(0, { tile: { row: 2, col: 4 } }))
    expect(first(session).fields).toHaveLength(3)
  })

  it.each([[true, 'minorPlayed'], [false, 'minorHand']] as const)('frees the watered fields of H019_DiskPlow and H020_Plots from the neighbour that they print: %s', (freed, zone) => {
    const plowTiles = (response: SessionResponse) => {
      const farm = farmOf(response)
      if (farm.farmType !== 'plow') throw new Error(farm.farmType)
      return farm.selectableTiles.map(({ row, col }) => `${row}-${col}`).sort()
    }
    const accept = (session: GameSession, response: SessionResponse) => {
      if (response.interaction.stateId !== 'wait' || !('options' in response.interaction.request)) throw new Error(JSON.stringify(response.interaction))
      return ok(session.resolveChoice(0, response.interaction.request.options!.find(({ value }) => !['__skip__', '__pass__'].includes(value))!.value))
    }

    const fencing = game((state, player) => {
      revealRoundSpaces(state, 'fencing')
      player[zone] = ['W057_SurveyorsChain']
      player.minorPlayed.push('H019_DiskPlow')
      player.fields = [field(0, 1)]
      player.resources.wood = 4
    }, options)
    ok(fencing.takeAction(0, 'fencing'))
    const fenced = ok(fencing.commitSelectionChoice(0, { edges: ['H-2-4', 'H-3-4', 'V-2-4', 'V-2-5'] }))
    if (freed) expect(plowTiles(accept(fencing, fenced))).toEqual(['1-4'])
    else expect(fenced.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })

    const plots = game((_state, player) => {
      player[zone] = ['W057_SurveyorsChain']
      player.fields = [field(0, 1)]
      player.canals = ['H-2-4', 'H-2-3', 'H-2-2', 'H-2-1']
      Object.assign(player.resources, { wood: 1, vegetable: 1 })
      player.minorHand.push('H020_Plots')
    }, options)
    expect(plowTiles(accept(plots, playFromHand(plots, 'H020_Plots')))).toEqual(freed ? ['0-0', '1-1', '2-1'] : ['0-0', '1-1'])
  })

  it('scores each group of touching field tiles once', () => {
    expect(countFieldTileGroups([])).toBe(0)
    expect(countFieldTileGroups([field(0, 1), field(0, 2), field(1, 2), field(2, 4), field(1, 3)])).toBe(2)
    expect(countFieldTileGroups([field(0, 0), field(1, 1), field(2, 2)])).toBe(3)
  })

  it('needs 1 field tile to be played', () => {
    const offered = (fields: Field[]) => {
      const session = game((_state, player) => {
        player.minorHand = ['W057_SurveyorsChain']
        player.resources.clay = 1
        player.fields = fields
      }, options)
      return JSON.stringify(session.takeAction(0, 'meeting-place').interaction).includes('W057')
    }
    expect([offered([]), offered([field(0, 1)])]).toEqual([false, true])
  })
})

it("W057 Surveyor's Chain also frees watered fields that replace terrain", () => {
  const tiles = (cards: string[]) => {
    const session = game((_state, player) => {
      player.minorPlayed = cards
      player.fields = [field(0, 1)]
      player.farmTerrain = [{ row: 0, col: 4, kind: 'moor' }, { row: 0, col: 2, kind: 'moor' }, { row: 2, col: 2, kind: 'moor' }]
    }, moorOptions)
    return session.withCtx(() => getMoorToFieldTiles(first(session))).map(({ row, col }) => `${row}-${col}`).sort()
  }
  expect(tiles([])).toEqual(['0-2'])
  expect(tiles(['W057_SurveyorsChain'])).toEqual(['0-2', '0-4'])
})

describe.each(irrigationVariants)('W087 Berry Bushes: %s', (_name, options) => {
  const sow = (zone: 'minorPlayed' | 'minorHand', others: string[] = []) => game((state, player) => {
    revealRoundSpaces(state, 'grain-utilization')
    player[zone] = ['W087_BerryBushes']
    player.minorPlayed.push(...others)
    player.fields = [field(0, 4), field(1, 4)]
    Object.assign(player.resources, { fruit: 2, vegetable: 1, grain: 1 })
  }, options)

  it('positive: sows fruit like a vegetable, with food for the water, and harvests it', () => {
    const session = sow('minorPlayed')
    expect(sowable(openSow(session))).toEqual({ '0-4': ['grain', 'vegetable', 'fruit'], '1-4': ['grain', 'vegetable', 'fruit'] })
    const restored = forkSession(session)
    sessions.push(restored)
    for (const entry of [session, restored]) {
      ok(entry.commitSelectionChoice(0, { crops: [{ row: 0, col: 4, crop: 'fruit' }] }))
      expect(first(entry).fields[0]).toEqual({ ...field(0, 4, [{ kind: 'fruit', remaining: 2 }]), food: 1 })
      expect(first(entry).resources.fruit).toBe(1)
      expect(category(entry, 'fruits')).toMatchObject({ quantity: 3, total: 2 })
    }
    ok(session.undoAction())
    expect(first(session).resources.fruit).toBe(2)
  })

  it('positive: harvests 1 fruit from the field, apart from the fruit of trees', () => {
    const session = game((state, player) => {
      player.minorPlayed = ['W087_BerryBushes']
      player.fields = [{ ...field(0, 4, [{ kind: 'fruit', remaining: 2 }]), food: 1 }]
      player.fruitTrees = [{ row: 1, col: 4, wood: 4 }]
      enterHarvestRound(state)
    }, options)
    answerHarvest(session)
    expect(first(session).resources.fruit).toBe(2)
    expect(first(session).fields[0]!.stacks).toEqual([{ kind: 'fruit', remaining: 1 }])
  })

  it('positive: sows fruit on a card field that takes vegetables', () => {
    const session = sow('minorPlayed', ['C070_LettucePatch'])
    const crops = Object.values(sowable(openSow(session)))
    expect(crops).toHaveLength(3)
    expect(crops[2]).toEqual(['vegetable', 'fruit'])
  })

  it('positive: starts sowing with fruit as the only seed', () => {
    const session = game((state, player) => {
      revealRoundSpaces(state, 'grain-utilization')
      player.minorPlayed = ['W087_BerryBushes']
      player.fields = [field(0, 4)]
      player.resources.fruit = 1
    }, options)
    expect(sowable(openSow(session))).toEqual({ '0-4': ['fruit'] })
  })

  it('negative: not from the hand', () => {
    expect(sowable(openSow(sow('minorHand')))).toEqual({ '0-4': ['grain', 'vegetable'], '1-4': ['grain', 'vegetable'] })
  })

  it('negative: not in a sow action limited to the new field', () => {
    const session = game((_state, player) => {
      player.minorPlayed = ['W087_BerryBushes']
      player.minorHand = ['G024_MoorPond']
      player.occupationPlayed = ['A088_HedgeKeeper', 'A145_Ropemaker', 'B095_MasterBricklayer', 'D122_ClayCarrier']
      Object.assign(player.resources, { fruit: 1, grain: 1, vegetable: 1, food: 20, wood: 5, clay: 5, reed: 5, stone: 5 })
    }, options)
    let response = playFromHand(session, 'G024_MoorPond')
    if (response.interaction.stateId === 'wait' && response.interaction.request.kind === 'choice') {
      response = ok(session.resolveChoice(0, response.interaction.request.options.find(({ value }) => value !== '__skip__')!.value))
    }
    expect(farmOf(response).farmType).toBe('plow')
    response = ok(session.commitSelectionChoice(0, { tile: { row: 0, col: 4 } }))
    if (response.interaction.stateId === 'wait' && response.interaction.request.kind === 'choice') {
      response = ok(session.resolveChoice(0, response.interaction.request.options.find(({ value }) => value !== '__skip__')!.value))
    }
    expect(sowable(response)).toEqual({ '0-4': ['grain', 'vegetable'] })
  })
})
