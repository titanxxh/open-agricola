import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { drawIrrigationMajorImprovementIds, getAvailableMajorImprovementIds, irrigationMajorImprovementIds, irrigationMillIds, standardMajorImprovementIds } from '../../shared/cards/major/supply'
import { recordRoundPlacement } from '../../shared/cards/helpers/round-placement'
import { createPlayerActionSpaces } from '../../shared/cards/player-action-space'
import type { GameState, PlayerState, Resource } from '../../shared/contract/types'
import { getUnusedFarmyardTilePositions } from '../../shared/domain/farmyard-usage-core'
import { getFarmyardTilePositions, positionKey } from '../../shared/domain/farm'
import { computeScores } from '../../shared/domain/scoring'
import { addWorkerRef } from '../../shared/domain/space'
import type { InitialStateOptions } from '../../shared/session/state-bootstrap'
import {
  answerHarvest, canalsForLevel, createIrrigationGame, enterHarvestRound, irrigationVariants, mill, offerMills, ownMill, riverTile, space,
} from './_helpers/irrigation-fixtures'
import { forkSession, revealRoundSpaces } from './_helpers/session-fixtures'

const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const track = (session: GameSession) => {
  sessions.push(session)
  return session
}
const game = (configure: (state: GameState, player: PlayerState) => void, options: InitialStateOptions = {}) =>
  track(createIrrigationGame(configure, options))

const occupy = (state: GameState, seat: number, id: string) => {
  const player = state.players[seat]!
  const person = player.workers[0]!
  person.location = { type: 'actionSpace', spaceId: id }
  addWorkerRef(space(state, id), player.id, person.id)
  recordRoundPlacement(player, id, person.id)
}

const onMill = (session: GameSession, seat: number, name: string) =>
  Object.fromEntries(Object.entries(session.state.players[seat]!.cardStates[mill(name)]?.counters ?? {}).filter(([, amount]) => amount > 0))
const goods = (session: GameSession, seat: number) => ({ ...session.state.players[seat]!.resources })
const gained = (session: GameSession, seat: number, before: Resource) =>
  Object.fromEntries(Object.entries(goods(session, seat)).flatMap(([key, amount]) => {
    const change = amount - (before[key as keyof Resource] ?? 0)
    return change === 0 ? [] : [[key, change]]
  }))

const choices = (response: SessionResponse) => {
  expect(response.ok, response.error).toBe(true)
  if (response.interaction.stateId !== 'wait' || response.interaction.request.kind !== 'choice') throw new Error('expected a choice')
  return response.interaction.request.options
}
const pick = (session: GameSession, seat: number, response: SessionResponse, actionId: string) => {
  const option = choices(response).find(({ labelKey, value }) => labelKey === `actions.${actionId}.name` || value === actionId)
  if (!option) throw new Error(`${actionId} is not among ${choices(response).map(({ value, labelKey }) => `${value}/${labelKey}`).join(', ')}`)
  return session.resolveChoice(seat, option.value)
}
const playCard = (session: GameSession, response: SessionResponse, cardId: string) => {
  const opened = pick(session, 0, response, 'improvement')
  return choices(opened).some(({ value }) => value === cardId) ? session.resolveChoice(0, cardId) : opened
}
const tiles = (response: SessionResponse) => {
  expect(response.ok, response.error).toBe(true)
  if (response.interaction.stateId !== 'wait' || response.interaction.request.kind !== 'selection'
    || response.interaction.request.selection.kind !== 'farm-position') throw new Error('expected a farm selection')
  return response.interaction.request.selection.selectablePositions
}
const farmType = (response: SessionResponse) => {
  expect(response.ok, response.error).toBe(true)
  return response.interaction.stateId === 'wait' && response.interaction.request.kind === 'farm-select'
    ? response.interaction.request.farm.farmType : undefined
}
const finished = (response: SessionResponse) => {
  expect(response.ok, response.error).toBe(true)
  expect(response.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
}
const passTurn = (session: GameSession) => {
  const { interaction } = session.getState()
  if (interaction.stateId !== 'wait') return
  expect(interaction.request.kind).toBe('confirm-next-player')
  expect(session.resolveChoice(interaction.playerIndex, 'confirm').ok).toBe(true)
}

const loads = [['a new session', (session: GameSession) => session], ['a restored session', (session: GameSession) => track(forkSession(session))]] as const

describe.each(irrigationVariants)('mills: %s', (_name, options) => {
  it('offers both majors and four different mills in the same order for the same seed', () => {
    const session = game(() => {}, options)
    const available = getAvailableMajorImprovementIds(session.state)
    expect(available).toEqual(expect.arrayContaining([...standardMajorImprovementIds, ...irrigationMajorImprovementIds]))
    const drawn = available.filter(id => irrigationMillIds.includes(id))
    expect(new Set(drawn).size).toBe(4)
    expect(drawIrrigationMajorImprovementIds(session.state.gameSeed!)).toEqual([...irrigationMajorImprovementIds, ...drawn])
    expect(getAvailableMajorImprovementIds(track(forkSession(session)).state)).toEqual(available)
  })

  it('pays the cost, places the tile next to water, covers the space and puts the bonus on the mill', () => {
    const session = game((state, player) => {
      revealRoundSpaces(state, 'major-improvement')
      offerMills(state, 'Brine')
      player.canals = canalsForLevel(3)
      Object.assign(player.resources, { wood: 1, reed: 1 })
      space(state, 'fishing').resources.food = 3
    }, options)
    expect(tiles(session.takeAction(0, 'major-improvement'))).toEqual([
      { row: 0, col: 3 }, { row: 0, col: 4 }, { row: 1, col: 4 }, { row: 2, col: 4 },
    ])
    expect(session.commitSelectionChoice(0, { positions: [{ row: 1, col: 3 }] }).ok).toBe(false)
    finished(session.commitSelectionChoice(0, { positions: [riverTile] }))

    const [owner] = session.state.players
    expect(owner).toMatchObject({ resources: { wood: 0, reed: 0 }, mills: [{ cardId: mill('Brine'), ...riverTile }] })
    expect(owner!.improvements).toContain(mill('Brine'))
    expect(getAvailableMajorImprovementIds(session.state)).not.toContain(mill('Brine'))
    expect(onMill(session, 0, 'Brine')).toEqual({ food: 2, canal: 1 })
    expect(space(session.state, 'fishing')).toMatchObject({ coveredBy: mill('Brine'), resources: { food: 3 }, gainPerRound: { food: 1 } })
    expect(getUnusedFarmyardTilePositions(owner!)).not.toContainEqual(riverTile)
  })

  it('continues a purchase and a harvest that were saved while the player had to choose', () => {
    const bought = game((state, player) => {
      revealRoundSpaces(state, 'major-improvement')
      offerMills(state, 'Pug')
      Object.assign(player.resources, { wood: 1, clay: 1 })
      space(state, 'clay-pit').resources.clay = 2
    }, options)
    tiles(bought.takeAction(0, 'major-improvement'))
    const placing = track(forkSession(bought))
    finished(placing.commitSelectionChoice(0, { positions: [riverTile] }))
    expect(placing.state.players[0]!.mills).toEqual([{ cardId: mill('Pug'), ...riverTile }])
    expect(onMill(placing, 0, 'Pug')).toEqual({ food: 1 })
    expect(space(placing.state, 'clay-pit')).toMatchObject({ coveredBy: mill('Pug'), resources: { clay: 2 }, gainPerRound: { clay: 2 } })

    const harvested = game(state => {
      enterHarvestRound(state)
      ownMill(state, 0, 'Brine', 'fishing', { level: 3, goods: { food: 2, canal: 1 } })
    }, options)
    expect(farmType(harvested.performRoundEnd())).toBe('canal')
    const building = track(forkSession(harvested))
    answerHarvest(building, building.commitSelectionChoice(0, { edges: ['H-0-4'] }))
    expect(building.state.players[0]!.canals).toEqual(['H-1-4', 'V-0-4', 'H-0-4'])
    expect(onMill(building, 0, 'Brine')).toEqual({})
  })

  it('uncovers the space when the purchase is undone', () => {
    const session = game((state, player) => {
      revealRoundSpaces(state, 'major-improvement')
      offerMills(state, 'Brine')
      Object.assign(player.resources, { wood: 1, reed: 1 })
      space(state, 'fishing').resources.food = 3
    }, options)
    session.takeAction(0, 'major-improvement')
    finished(session.commitSelectionChoice(0, { positions: [riverTile] }))
    expect(session.undoAction().ok).toBe(true)
    expect(session.state.players[0]).toMatchObject({ mills: [], resources: { wood: 1, reed: 1 } })
    expect(space(session.state, 'fishing').coveredBy).toBeUndefined()
    const before = goods(session, 0)
    finished(session.takeAction(0, 'fishing'))
    expect(gained(session, 0, before)).toEqual({ food: 3 })
  })

  it('places the tile without a question when only one space is possible', () => {
    const session = game((state, player) => {
      revealRoundSpaces(state, 'major-improvement')
      offerMills(state, 'Cider')
      player.fruitTrees = [{ row: 1, col: 4, wood: 1 }, { row: 2, col: 4, wood: 1 }]
      Object.assign(player.resources, { wood: 1, reed: 1 })
    }, options)
    finished(session.takeAction(0, 'major-improvement'))
    expect(session.state.players[0]!.mills).toEqual([{ cardId: mill('Cider'), ...riverTile }])
    expect(onMill(session, 0, 'Cider')).toEqual({ food: 1 })
  })

  it('cannot be built without an empty space next to water', () => {
    const session = game((state, player) => {
      revealRoundSpaces(state, 'major-improvement')
      offerMills(state, 'Cider')
      player.fruitTrees = [0, 1, 2].map(row => ({ row, col: 4, wood: 1 }))
      Object.assign(player.resources, { wood: 1, reed: 1, clay: 2 })
    }, options)
    expect(choices(session.takeAction(0, 'major-improvement')).map(({ value }) => value)).not.toContain(mill('Cider'))
    expect(session.resolveChoice(0, mill('Cider')).ok).toBe(false)
  })

  it('is not offered when B038_FutureBuildingSite locks the only empty space next to water', () => {
    const shop = (locked: boolean) => game((state, player) => {
      revealRoundSpaces(state, 'major-improvement')
      offerMills(state, 'Cider')
      player.minorPlayed = locked ? ['B038_FutureBuildingSite'] : []
      player.cardStates.B038_FutureBuildingSite = { extraData: { locked: [{ row: 0, col: 0 }, { row: 1, col: 1 }, { row: 2, col: 1 }] } }
      player.canals = ['H-0-4', 'H-0-3', 'H-0-2', 'H-0-1', 'H-0-0']
      player.fruitTrees = [{ row: 0, col: 1, wood: 1 }, { row: 0, col: 2, wood: 1 }, { row: 0, col: 3, wood: 1 },
        { row: 0, col: 4, wood: 1 }, { row: 1, col: 4, wood: 1 }, { row: 2, col: 4, wood: 1 }]
      Object.assign(player.resources, { wood: 1, reed: 1, clay: 0, stone: 0 })
    }, options)
    expect(shop(true).takeAction(0, 'major-improvement').ok).toBe(false)
    const open = shop(false)
    finished(open.takeAction(0, 'major-improvement'))
    expect(open.state.players[0]!.mills).toEqual([{ cardId: mill('Cider'), row: 0, col: 0 }])
  })

  it('can use the space of a fruit tree that is cut while the player chooses', () => {
    const session = game((state, player) => {
      revealRoundSpaces(state, 'major-improvement')
      offerMills(state, 'Cider')
      player.fruitTrees = [{ ...riverTile, wood: 1 }]
      Object.assign(player.resources, { wood: 1, reed: 1 })
    }, options)
    expect(tiles(session.takeAction(0, 'major-improvement'))).toEqual([{ row: 1, col: 4 }, { row: 2, col: 4 }])
    expect(session.commitSelectionChoice(0, { positions: [riverTile] }).ok).toBe(false)
    expect(session.takeAnytimeAction(0, 'cut-fruit-trees').ok).toBe(true)
    expect(tiles(session.commitSelectionChoice(0, { positions: [riverTile] }))).toEqual([riverTile, { row: 1, col: 4 }, { row: 2, col: 4 }])
    finished(session.commitSelectionChoice(0, { positions: [riverTile] }))
    expect(session.state.players[0]!.mills).toEqual([{ cardId: mill('Cider'), ...riverTile }])
  })

  it('asks for an undo when a cut tree leaves no space for the tile', () => {
    const locked = [{ row: 0, col: 0 }, { row: 1, col: 1 }, { row: 2, col: 1 }]
    const dryTree = { row: 1, col: 2 }
    const session = game((state, player) => {
      revealRoundSpaces(state, 'major-improvement')
      offerMills(state, 'Cider')
      player.minorPlayed = ['B038_FutureBuildingSite']
      player.cardStates.B038_FutureBuildingSite = { extraData: { locked } }
      player.canals = ['H-0-0', 'H-1-1']
      player.fruitTrees = [{ ...dryTree, wood: 1 }]
      const kept = [...locked, ...player.roomTiles, dryTree].map(positionKey)
      player.fields = getFarmyardTilePositions(player)
        .filter(tile => !kept.includes(positionKey(tile))).map(tile => ({ ...tile, stacks: [] }))
      Object.assign(player.resources, { wood: 1, reed: 1, clay: 0, stone: 0 })
    }, options)
    expect(tiles(session.takeAction(0, 'major-improvement'))).toEqual(locked.slice(0, 2))
    expect(session.takeAnytimeAction(0, 'cut-fruit-trees').ok).toBe(true)
    expect(session.commitSelectionChoice(0, { positions: [dryTree] })).toMatchObject({
      ok: true, interaction: { request: { kind: 'engine-blocked' }, allowedCommands: ['undoStep', 'undoAction'] },
    })
    expect(session.undoStep(0).ok).toBe(true)
    expect(tiles(session.undoStep(0))).toEqual(locked.slice(0, 2))
    finished(session.commitSelectionChoice(0, { positions: [locked[0]!] }))
  })

  it('counts the goods put on a mill for B140_FarmyardWorker of its owner', () => {
    const reward = (loaded?: Record<string, number>) => {
      const session = game(state => {
        ownMill(state, 1, 'Pug', 'clay-pit', { goods: loaded })
        state.players[1]!.occupationPlayed = ['B140_FarmyardWorker']
      }, options)
      const before = goods(session, 1).food
      for (const [seat, id] of [[0, 'clay-pit'], [1, 'forest'], [0, 'reed-bank'], [1, 'grain-seeds']] as const) {
        finished(session.takeAction(seat, id))
        passTurn(session)
      }
      expect(session.state.round).toBe(2)
      return goods(session, 1).food - before
    }
    expect(reward()).toBe(2)
    expect(reward({ food: 1 })).toBe(0)
  })

  it('leaves the Day Laborer action of D127_HardworkingMan as printed', () => {
    const session = game((state, player) => {
      ownMill(state, 1, 'Common', 'day-laborer')
      space(state, 'day-laborer').resources.food = 4
      player.occupationPlayed = ['D127_HardworkingMan']
      state.players[1]!.rooms = 3
      state.players[1]!.roomTiles.push({ row: 0, col: 0 })
      state.actionSpaces.push(...createPlayerActionSpaces(state))
      Object.assign(player.resources, { wood: 0, clay: 0, reed: 0, stone: 0 })
    }, options)
    const before = goods(session, 0)
    finished(session.takeAction(0, 'D127_HardworkingMan'))
    expect(gained(session, 0, before)).toEqual({ food: 2 })
    expect(space(session.state, 'day-laborer').resources.food).toBe(4)
    expect(onMill(session, 1, 'Common')).toEqual({})
  })

  it.each(loads)('offers the Day Laborer action of D127_HardworkingMan after its owner built the Common Mill there: %s', (_load, load) => {
    const built = game((state, player) => {
      offerMills(state, 'Common')
      player.occupationPlayed = ['D127_HardworkingMan']
      state.players[1]!.rooms = 3
      state.players[1]!.roomTiles.push({ row: 0, col: 0 })
      state.actionSpaces.push(...createPlayerActionSpaces(state))
      space(state, 'day-laborer').resources.food = 4
      Object.assign(player.resources, { wood: 1, clay: 0, reed: 1, stone: 0 })
    }, options)
    const before = goods(built, 0)
    expect(tiles(playCard(built, built.takeAction(0, 'D127_HardworkingMan'), mill('Common')))).toContainEqual(riverTile)
    expect(built.commitSelectionChoice(0, { positions: [riverTile] }).ok).toBe(true)
    const session = load(built)
    expect(space(session.state, 'day-laborer').coveredBy).toBe(mill('Common'))
    finished(pick(session, 0, session.getState(), 'day-laborer'))
    expect(gained(session, 0, before)).toEqual({ wood: -1, reed: -1, food: 2 })
    expect(space(session.state, 'day-laborer').resources.food).toBe(4)
  })

  it.each([
    [1, { food: 1 }], [2, { food: 2 }], [3, { food: 2, clay: 1 }], [4, { food: 3, clay: 1 }],
  ])('puts the bonus of level %i on the mill when another player uses the space', (level, bonus) => {
    const session = game(state => {
      ownMill(state, 1, 'Pug', 'clay-pit', { level })
      space(state, 'clay-pit').resources.clay = 2
    }, options)
    const before = goods(session, 1)
    finished(session.takeAction(0, 'clay-pit'))
    expect(onMill(session, 1, 'Pug')).toEqual(bonus)
    expect(gained(session, 1, before)).toEqual({})
  })

  it('gives no bonus to its owner', () => {
    const session = game(state => ownMill(state, 0, 'Cider', 'fruit-seeds'), options)
    finished(session.takeAction(0, 'fruit-seeds'))
    expect(onMill(session, 0, 'Cider')).toEqual({})
  })

  it('adds nothing to a mill that holds goods, also after its level has risen', () => {
    const visited = (loaded?: Record<string, number>) => {
      const session = game(state => {
        ownMill(state, 1, 'Pug', 'clay-pit', { level: 3, goods: loaded })
        space(state, 'clay-pit').resources.clay = 2
        Object.assign(state.players[1]!.resources, { wood: 1 })
        state.currentPlayerIndex = 1
        state.players.forEach((player, seat) => { player.startPlayer = seat === 1 })
      }, options)
      const built = session.takeAction(1, 'irrigation')
      expect(built.ok, built.error).toBe(true)
      finished(session.commitSelectionChoice(1, { edges: ['H-0-4'] }))
      passTurn(session)
      finished(session.takeAction(0, 'clay-pit'))
      return onMill(session, 1, 'Pug')
    }
    expect(visited({ food: 1 })).toEqual({ food: 1 })
    expect(visited()).toEqual({ food: 3, clay: 1 })
  })

  it('moves the goods of every mill to the supply in the harvest, and only then takes a new bonus', () => {
    const session = game((state, player) => {
      enterHarvestRound(state)
      ownMill(state, 0, 'Pug', 'clay-pit', { level: 3, goods: { food: 2, clay: 1 } })
      ownMill(state, 0, 'Fiber', 'reed-bank', { tile: { row: 1, col: 4 }, level: 3, goods: { food: 1 } })
      player.resources.food = 20
    }, options)
    const before = goods(session, 0)
    const response = answerHarvest(session)
    expect(response.state.round).toBe(5)
    expect(onMill(session, 0, 'Pug')).toEqual({})
    expect(onMill(session, 0, 'Fiber')).toEqual({})
    expect(session.state.players[0]!.resources.clay - before.clay).toBe(1)
    const moved = session.state.events.filter(event => event.type === 'card.stackChanged' && event.reason === 'take')
    expect(moved).toHaveLength(2)
  })

  it('builds the canal of the bonus for free during the harvest', () => {
    const session = game(state => {
      enterHarvestRound(state)
      ownMill(state, 0, 'Brine', 'fishing', { level: 3, goods: { food: 2, canal: 1 } })
    }, options)
    const response = session.performRoundEnd()
    expect(farmType(response)).toBe('canal')
    if (response.interaction.stateId !== 'wait') throw new Error('expected a request')
    expect(response.interaction).toMatchObject({ playerIndex: 0, request: { farm: { maxSelections: 1 } } })
    const wood = session.state.players[0]!.resources.wood
    const built = session.commitSelectionChoice(0, { edges: ['H-0-4'] })
    answerHarvest(session, built)
    expect(session.state.players[0]!.canals).toEqual(['H-1-4', 'V-0-4', 'H-0-4'])
    expect(session.state.players[0]!.resources.wood).toBe(wood)
    expect(onMill(session, 0, 'Brine')).toEqual({})
  })

  it.each([['Common', 'day-laborer', 2, 4], ['Brine', 'fishing', 1, 3], ['Brine', 'fishing', 1, 0]] as const)(
    'gives the printed food of the %s Mill to a person who joins with cider, and the bonus to the owner', (name, id, printed, stocked) => {
      const session = game((state, player) => {
        ownMill(state, 1, name, id)
        occupy(state, 1, id)
        space(state, id).resources.food = stocked
        player.resources.cider = 1
      }, options)
      const before = goods(session, 0)
      expect(choices(session.takeAction(0, id)).map(({ value }) => value)).toEqual([`with-cider:${id}`])
      let response = session.resolveChoice(0, `with-cider:${id}`)
      if (name === 'Brine') response = pick(session, 0, pick(session, 0, response, 'collect'), '__done__')
      finished(response)
      expect(gained(session, 0, before)).toEqual({ food: printed + stocked, cider: -1 })
      expect(onMill(session, 1, name)).toEqual({ food: 1 })
    })

  it('gives 1 grain in summer on the covered Day Laborer', () => {
    const session = game(state => {
      ownMill(state, 1, 'Common', 'day-laborer')
      space(state, 'day-laborer').resources.food = 2
      state.throughTheSeasons = { startSeason: 'summer', currentSeason: 'summer' }
    }, { ...options, enableThroughTheSeasons: true })
    const before = goods(session, 0)
    finished(session.takeAction(0, 'day-laborer'))
    expect(gained(session, 0, before)).toEqual({ food: 2, grain: 1 })
  })

  it('cannot be returned by a card, unlike the other majors', () => {
    const session = game((state, player) => {
      revealRoundSpaces(state, 'major-improvement')
      ownMill(state, 0, 'Pug', 'clay-pit')
      player.improvements.push('Major_Irrigation_FoodPress')
      state.availableMajorImprovements = ['Major_Well']
      state.majorImprovementSupply &&= [{ stackId: 'moor-well', familyId: 'well', visibleId: 'Major_Well', cardIds: ['Major_Well'] }]
      player.minorPlayed = ['G027_Negotiation']
      Object.assign(player.resources, { wood: 1, stone: 3 })
    }, options)
    const payments = choices(session.takeAction(0, 'major-improvement')).flatMap(({ effectPreview }) =>
      effectPreview?.kind === 'payment' ? [effectPreview.cardUsed] : [])
    expect(payments).toHaveLength(2)
    expect(payments).toEqual(expect.arrayContaining([undefined, 'Major_Irrigation_FoodPress']))
  })

  it('scores 0, 1, 1 and 2 points at levels 1 to 4', () => {
    const total = (configure: (state: GameState) => void) => {
      const session = game(configure, options)
      return session.withCtx(() => computeScores(session.state))[0]!.categories.find(({ key }) => key === 'cardBonusVp')?.total ?? 0
    }
    const bonus = [1, 2, 3, 4].map(level => total(state => ownMill(state, 0, 'Pug', 'clay-pit', { level })))
    expect(bonus).toEqual([0, 1, 1, 2])
  })
})

describe.each(irrigationVariants)('spaces changed by a mill: %s', (_name, options) => describe.each(loads)('%s', (_load, load) => {
  const use = (name: string, spaceId: string, configure: (state: GameState, player: PlayerState) => void = () => {}) => {
    const session = load(game((state, player) => {
      ownMill(state, 1, name, spaceId)
      configure(state, player)
    }, options))
    expect(space(session.state, spaceId).coveredBy).toBe(mill(name))
    return session
  }

  it('Brine Mill: takes the food and builds a canal for free, in any combination', () => {
    const stocked = (state: GameState) => { space(state, 'fishing').resources.food = 3 }
    const both = use('Brine', 'fishing', stocked)
    const before = goods(both, 0)
    const built = pick(both, 0, pick(both, 0, both.takeAction(0, 'fishing'), 'collect'), 'build-canals')
    expect(farmType(built)).toBe('canal')
    finished(both.commitSelectionChoice(0, { edges: ['H-1-4'] }))
    expect(gained(both, 0, before)).toEqual({ food: 3 })
    expect(both.state.players[0]!.canals).toEqual(['H-1-4'])
    expect(onMill(both, 1, 'Brine')).toEqual({ food: 1 })

    const greedy = use('Brine', 'fishing', stocked)
    pick(greedy, 0, greedy.takeAction(0, 'fishing'), 'build-canals')
    expect(greedy.commitSelectionChoice(0, { edges: ['H-1-4', 'H-1-3'] })).toMatchObject({ ok: false, error: 'TOO_MANY_CANALS' })
    expect(greedy.state.players[0]!.canals).toEqual([])

    const empty = use('Brine', 'fishing', state => { space(state, 'fishing').resources.food = 0 })
    expect(empty.getState().actionAvailability?.fishing).toBe(true)
    expect(farmType(empty.takeAction(0, 'fishing'))).toBe('canal')
    finished(empty.commitSelectionChoice(0, { edges: ['H-1-4'] }))
  })

  it('Grain Mill: gives 1 grain and lets the player sow grain only', () => {
    const farm = (...cols: number[]) => use('Grain', 'grain-seeds', (_state, player) => {
      player.fields = cols.map(row => ({ row, col: 4, stacks: [] }))
      player.resources.vegetable = 1
    })
    const session = farm(0, 1)
    const before = goods(session, 0)
    const response = pick(session, 0, session.takeAction(0, 'grain-seeds'), 'sow')
    expect(farmType(response)).toBe('sow')
    if (response.interaction.stateId !== 'wait' || response.interaction.request.kind !== 'farm-select'
      || response.interaction.request.farm.farmType !== 'sow') throw new Error('expected a sow selection')
    expect(response.interaction.request.farm.selectableFields.map(({ allowedCrops }) => allowedCrops)).toEqual([['grain'], ['grain']])
    finished(session.commitSelectionChoice(0, { crops: [{ row: 0, col: 4, crop: 'grain' }] }))
    expect(gained(session, 0, before)).toEqual({})
    expect(session.state.players[0]!.fields[0]!.stacks).toEqual([{ kind: 'grain', remaining: 3 }])

    const oneField = farm(0)
    finished(pick(oneField, 0, oneField.takeAction(0, 'grain-seeds'), 'sow'))
    expect(oneField.state.players[0]!.fields[0]!.stacks).toEqual([{ kind: 'grain', remaining: 3 }])

    const declined = farm(0)
    finished(pick(declined, 0, declined.takeAction(0, 'grain-seeds'), '__skip__'))
    expect(declined.state.players[0]).toMatchObject({ resources: { grain: 1 }, fields: [{ stacks: [] }] })

    const noField = farm()
    const start = goods(noField, 0)
    finished(noField.takeAction(0, 'grain-seeds'))
    expect(gained(noField, 0, start)).toEqual({ grain: 1 })
  })

  it('Common Mill: turns Day Laborer into an accumulation space for 2 food', () => {
    const empty = use('Common', 'day-laborer')
    expect(empty.getState().actionAvailability?.['day-laborer']).toBe(false)
    const session = use('Common', 'day-laborer', state => { space(state, 'day-laborer').resources.food = 4 })
    const before = goods(session, 0)
    finished(session.takeAction(0, 'day-laborer'))
    expect(gained(session, 0, before)).toEqual({ food: 4 })
    expect(space(session.state, 'day-laborer').resources.food).toBe(0)
  })

  it('Common, Pug and Fiber Mill: change what the spaces accumulate each round', () => {
    const session = load(game(state => {
      ownMill(state, 1, 'Common', 'day-laborer')
      ownMill(state, 1, 'Pug', 'clay-pit', { tile: { row: 1, col: 4 } })
      ownMill(state, 0, 'Fiber', 'reed-bank')
      for (const id of ['day-laborer', 'clay-pit', 'reed-bank']) Object.assign(space(state, id).resources, { food: 0, clay: 0, reed: 0, wood: 0 })
    }, options))
    enterHarvestRound(session.state, 2)
    answerHarvest(session)
    expect(session.state.round).toBe(3)
    expect(space(session.state, 'day-laborer').resources).toMatchObject({ food: 2 })
    expect(space(session.state, 'clay-pit').resources).toMatchObject({ clay: 2 })
    expect(space(session.state, 'reed-bank').resources).toMatchObject({ wood: 1, reed: 1 })
  })

  it('Wood Mill: gives 1 wild boar with the wood', () => {
    const session = use('Wood', 'forest', state => { space(state, 'forest').resources.wood = 3 })
    const before = goods(session, 0)
    expect(session.takeAction(0, 'forest').interaction).toMatchObject({ request: { kind: 'animal-reorg' } })
    finished(session.resolveChoice(0, 'confirm', { zones: [{ id: 'house:2-0', zoneType: 'house', animalType: 'boar', animalCount: 1 }] }))
    expect(gained(session, 0, before)).toEqual({ wood: 3, boar: 1 })
    expect(use('Wood', 'forest', state => { space(state, 'forest').resources.wood = 0 }).getState().actionAvailability?.forest).toBe(false)
  })

  describe('Council Mill', () => {
    const buyer = (state: GameState, player: PlayerState) => {
      player.minorHand = ['A041_VegetableSlicer', '__test_placeholder__']
      player.resources.wood = 0
      state.players.forEach((entry, seat) => { entry.startPlayer = seat === 1 })
    }
    const starters = (session: GameSession) => session.state.players.map(({ startPlayer }) => startPlayer)

    it('takes 1 building resource off a minor improvement', () => {
      const uncovered = game(buyer, options)
      finished(uncovered.takeAction(0, 'meeting-place'))
      expect(uncovered.state.players[0]!.minorPlayed).toEqual([])

      const session = use('Council', 'meeting-place', buyer)
      finished(pick(session, 0, playCard(session, session.takeAction(0, 'meeting-place'), 'A041_VegetableSlicer'), 'set-first-player'))
      expect(session.state.players[0]).toMatchObject({ minorPlayed: ['A041_VegetableSlicer'], resources: { wood: 0 } })
      expect(starters(session)).toEqual([true, false])
      expect(onMill(session, 1, 'Council')).toEqual({ food: 1 })

      const owner = load(game((state, player) => {
        ownMill(state, 0, 'Council', 'meeting-place')
        buyer(state, player)
      }, options))
      finished(pick(owner, 0, playCard(owner, owner.takeAction(0, 'meeting-place'), 'A041_VegetableSlicer'), '__done__'))
      expect(owner.state.players[0]!.minorPlayed).toEqual(['A041_VegetableSlicer'])
      expect(onMill(owner, 0, 'Council')).toEqual({})
    })

    it('lets the player take the starting player marker, play the card, or both', () => {
      const cardOnly = use('Council', 'meeting-place', buyer)
      finished(pick(cardOnly, 0, playCard(cardOnly, cardOnly.takeAction(0, 'meeting-place'), 'A041_VegetableSlicer'), '__done__'))
      expect(cardOnly.state.players[0]!.minorPlayed).toEqual(['A041_VegetableSlicer'])
      expect(starters(cardOnly)).toEqual([false, true])

      const markerOnly = use('Council', 'meeting-place', buyer)
      finished(pick(markerOnly, 0, pick(markerOnly, 0, markerOnly.takeAction(0, 'meeting-place'), 'set-first-player'), '__done__'))
      expect(markerOnly.state.players[0]!.minorPlayed).toEqual([])
      expect(starters(markerOnly)).toEqual([true, false])

      const noCard = use('Council', 'meeting-place', (state, player) => {
        buyer(state, player)
        player.minorHand = ['__test_placeholder__']
      })
      finished(noCard.takeAction(0, 'meeting-place'))
      expect(starters(noCard)).toEqual([true, false])
    })

    it('takes 1 building resource off, and offers the marker, when a card places the person there', () => {
      const session = use('Council', 'meeting-place', (state, player) => {
        buyer(state, player)
        revealRoundSpaces(state, 'major-improvement')
        player.minorHand = ['C003_CarriageTrip', 'A041_VegetableSlicer', '__test_placeholder__']
      })
      const placing = pick(session, 0, session.takeAction(0, 'major-improvement'), 'place-farmer')
      const response = pick(session, 0, placing, 'meeting-place')
      finished(pick(session, 0, playCard(session, response, 'A041_VegetableSlicer'), '__done__'))
      expect(session.state.players[0]).toMatchObject({ minorPlayed: ['A041_VegetableSlicer'], resources: { wood: 0 } })
      expect(starters(session)).toEqual([false, true])
      expect(onMill(session, 1, 'Council')).toEqual({ food: 1 })
    })

    it('takes 1 building resource off each time when F151_SundayWorker repeats the action', () => {
      const session = use('Council', 'meeting-place', (state, player) => {
        buyer(state, player)
        state.round = 7
        player.occupationPlayed = ['F151_SundayWorker']
        player.minorHand = ['A041_VegetableSlicer', 'A048_ShavingHorse', '__test_placeholder__']
      })
      const first = pick(session, 0, playCard(session, session.takeAction(0, 'meeting-place'), 'A041_VegetableSlicer'), '__done__')
      const paid = pick(session, 0, first, choices(first).find(({ value }) => value !== '__skip__')!.value)
      finished(pick(session, 0, playCard(session, paid, 'A048_ShavingHorse'), '__done__'))
      expect(session.state.players[0]).toMatchObject({ minorPlayed: ['A041_VegetableSlicer', 'A048_ShavingHorse'], resources: { wood: 0, food: 19 } })
      expect(starters(session)).toEqual([false, true])
    })

    it('gives no discount on the extra improvement of C096_Merchant', () => {
      const after = (wood: number) => {
        const session = use('Council', 'meeting-place', (state, player) => {
          buyer(state, player)
          player.occupationPlayed = ['C096_Merchant']
          player.minorHand = ['A041_VegetableSlicer', 'A048_ShavingHorse', '__test_placeholder__']
          player.resources.wood = wood
        })
        return { session, response: playCard(session, session.takeAction(0, 'meeting-place'), 'A041_VegetableSlicer') }
      }
      const poor = after(0)
      finished(pick(poor.session, 0, poor.response, '__done__'))
      expect(poor.session.state.players[0]!.minorPlayed).toEqual(['A041_VegetableSlicer'])

      const { session, response } = after(1)
      finished(pick(session, 0, pick(session, 0, pick(session, 0, response, 'pay'), 'improvement'), '__done__'))
      expect(session.state.players[0]).toMatchObject({ minorPlayed: ['A041_VegetableSlicer', 'A048_ShavingHorse'], resources: { wood: 0, food: 19 } })
    })

    it.each([['H096_TravelingSalesman', 'occupationPlayed'], ['E024_Ambition', 'minorPlayed']] as const)(
      'gives no discount on a major improvement that %s allows there', (card, zone) => {
        const shop = (clay: number) => use('Council', 'meeting-place', (state, player) => {
          buyer(state, player)
          player[zone] = [card]
          player.minorHand = ['__test_placeholder__']
          Object.assign(player.resources, { clay, reed: 0, stone: 0 })
          state.availableMajorImprovements = ['Major_Fireplace1']
          state.majorImprovementSupply &&= [{ stackId: 'fireplace', familyId: 'fireplace', visibleId: 'Major_Fireplace1', cardIds: ['Major_Fireplace1'] }]
        })
        const poor = shop(1)
        finished(poor.takeAction(0, 'meeting-place'))
        expect(poor.state.players[0]!.improvements).toEqual([])

        const session = shop(2)
        finished(pick(session, 0, playCard(session, session.takeAction(0, 'meeting-place'), 'Major_Fireplace1'), '__done__'))
        expect(session.state.players[0]).toMatchObject({ improvements: ['Major_Fireplace1'], resources: { clay: 0 } })
      })
  })

  it('Council Mill: does not change the cost on other spaces', () => {
    const session = use('Council', 'meeting-place', (state, player) => {
      revealRoundSpaces(state, 'major-improvement')
      player.minorHand = ['A041_VegetableSlicer', '__test_placeholder__']
      Object.assign(player.resources, { wood: 0, clay: 0, reed: 0, stone: 0 })
    })
    expect(session.getState().actionAvailability?.['major-improvement']).toBe(false)
  })

  it('Furrow Mill: plows 1 field for free or exactly 2 for 2 food', () => {
    const session = use('Furrow', 'farmland')
    const before = goods(session, 0)
    const opened = session.takeAction(0, 'farmland')
    expect(choices(opened)).toHaveLength(2)
    let response = session.resolveChoice(0, choices(opened)[1]!.value)
    expect(farmType(response)).toBe('plow')
    response = session.commitSelectionChoice(0, { tile: riverTile })
    expect(farmType(response)).toBe('plow')
    expect(session.resolveChoice(0, '__skip__').ok).toBe(false)
    finished(session.commitSelectionChoice(0, { tile: { row: 0, col: 3 } }))
    expect(gained(session, 0, before)).toEqual({ food: -2 })
    expect(session.state.players[0]!.fields).toHaveLength(2)

    const lastSpaces = use('Furrow', 'farmland', (_state, player) => {
      player.minorPlayed = ['B038_FutureBuildingSite']
      player.cardStates.B038_FutureBuildingSite = { extraData: { locked: [{ row: 0, col: 0 }, { row: 1, col: 1 }, { row: 2, col: 1 }] } }
      player.fields = [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [1, 4], [2, 2], [2, 3], [2, 4]].map(([row, col]) => ({ row: row!, col: col!, stacks: [] }))
    })
    const offered = lastSpaces.takeAction(0, 'farmland')
    expect(farmType(lastSpaces.resolveChoice(0, choices(offered)[1]!.value))).toBe('plow')
    expect(lastSpaces.commitSelectionChoice(0, { tile: { row: 0, col: 0 } }).ok).toBe(false)
    expect(farmType(lastSpaces.commitSelectionChoice(0, { tile: riverTile }))).toBe('plow')
    finished(lastSpaces.commitSelectionChoice(0, { tile: { row: 0, col: 0 } }))
    expect(lastSpaces.state.players[0]!.fields).toHaveLength(11)

    const poor = use('Furrow', 'farmland', (_state, player) => { player.resources.food = 1 })
    expect(farmType(poor.takeAction(0, 'farmland'))).toBe('plow')
    finished(poor.commitSelectionChoice(0, { tile: riverTile }))
    expect(poor.state.players[0]!.resources.food).toBe(1)
  })

  it.each([[1, 1], [2, 1], [3, 2], [5, 3], [7, 4]])('Guild Mill: gives food for %i occupations in play', (played, food) => {
    const session = use('Guild', 'lessons', (_state, player) => {
      player.occupationPlayed = Array.from({ length: played - 1 }, (_, index) => `__test_placeholder_${index}__`)
      player.occupationHand = ['A115_ChiefForester', '__test_placeholder__']
    })
    const before = goods(session, 0)
    finished(session.takeAction(0, 'lessons'))
    expect(session.state.players[0]!.occupationPlayed).toHaveLength(played)
    expect(gained(session, 0, before)).toEqual(food - (played > 1 ? 1 : 0) === 0 ? {} : { food: food - (played > 1 ? 1 : 0) })
  })

  it('Orchard Mill: combines a minor improvement, planting and pressing', () => {
    const visitor = (_state: GameState, player: PlayerState) => {
      player.minorHand = ['A005_ClayEmbankment', '__test_placeholder__']
      player.improvements.push('Major_Fireplace1')
      Object.assign(player.resources, { fruit: 3, food: 5, clay: 4 })
    }
    const session = use('Orchard', 'fruit-utilization', visitor)
    const opened = session.takeAction(0, 'fruit-utilization')
    expect(choices(opened).map(({ labelKey }) => labelKey)).toEqual([
      'actions.improvement.name', 'actions.plant-fruit-trees.name', 'actions.press-fruit.name',
    ])
    const planting = pick(session, 0, playCard(session, opened, 'A005_ClayEmbankment'), 'plant-fruit-trees')
    expect(tiles(planting)).toHaveLength(13)
    const pressing = pick(session, 0, session.commitSelectionChoice(0, { positions: [{ row: 0, col: 3 }, { row: 0, col: 4 }] }), 'press-fruit')
    finished(pressing)
    expect(session.state.players[1]!.minorHand).toContain('A005_ClayEmbankment')
    expect(session.state.players[0]).toMatchObject({
      fruitTrees: [{ row: 0, col: 3, wood: 1 }, { row: 0, col: 4, wood: 1 }],
      resources: { fruit: 0, cider: 2, food: 4, clay: 6 },
    })
    expect(onMill(session, 1, 'Orchard')).toEqual({ food: 1 })

    const noCard = use('Orchard', 'fruit-utilization', (state, player) => {
      visitor(state, player)
      player.minorHand = ['__test_placeholder__']
      player.improvements = []
    })
    finished(noCard.takeAction(0, 'fruit-utilization').interaction.stateId === 'wait'
      ? noCard.commitSelectionChoice(0, { positions: [{ row: 0, col: 3 }] }) : noCard.getState())
    expect(noCard.state.players[0]).toMatchObject({ minorPlayed: [], resources: { fruit: 2, cider: 1 } })
  })

  it('Cider Mill: gives 1 fruit and 1 cider', () => {
    const session = use('Cider', 'fruit-seeds')
    const before = goods(session, 0)
    finished(session.takeAction(0, 'fruit-seeds'))
    expect(gained(session, 0, before)).toEqual({ fruit: 1, cider: 1 })
  })

  it('Drainage Mill: builds up to 4 canals and gives 1 clay, stone or reed', () => {
    const session = use('Drainage', 'irrigation', (_state, player) => { player.resources.wood = 5 })
    const before = goods(session, 0)
    expect(session.takeAction(0, 'irrigation').interaction).toMatchObject({ request: { farm: { farmType: 'canal', maxSelections: 4 } } })
    expect(session.commitSelectionChoice(0, { edges: ['H-1-4', 'H-1-3', 'H-1-2', 'H-1-1', 'H-1-0'] }))
      .toMatchObject({ ok: false, error: 'TOO_MANY_CANALS' })
    expect(session.state.players[0]).toMatchObject({ canals: [], resources: { wood: 5 } })
    const response = session.commitSelectionChoice(0, { edges: ['H-1-4', 'H-1-3', 'H-1-2', 'V-0-2'] })
    expect(choices(response)).toHaveLength(3)
    finished(session.resolveChoice(0, choices(response)[1]!.value))
    expect(gained(session, 0, before)).toEqual({ wood: -4, stone: 1 })
  })

  it('Drainage Mill: gives no building resource without a canal', () => {
    const poor = use('Drainage', 'irrigation', (_state, player) => { player.resources.wood = 0 })
    expect(poor.takeAction(0, 'irrigation').ok).toBe(false)
    const session = use('Drainage', 'irrigation', (_state, player) => { player.resources.wood = 1 })
    session.takeAction(0, 'irrigation')
    expect(session.commitSelectionChoice(0, { edges: [] }).ok).toBe(false)
  })
}))

describe('the supply of mills', () => {
  it('has no card twice with 6 players', () => {
    const session = game(() => {}, { playerCount: 6 })
    const available = getAvailableMajorImprovementIds(session.state)
    expect(new Set(available).size).toBe(available.length)
    expect(available).toHaveLength(standardMajorImprovementIds.length + irrigationMajorImprovementIds.length + 4)
  })

  it('gives a solo player the bonus only when the mill is built, and keeps the 2 wood of the solo Forest', () => {
    const session = game((state, player) => {
      revealRoundSpaces(state, 'major-improvement')
      offerMills(state, 'Wood')
      Object.assign(player.resources, { clay: 2, stone: 1 })
      player.fruitTrees = [{ row: 1, col: 4, wood: 1 }, { row: 2, col: 4, wood: 1 }]
      player.pastures = [{ id: 'pasture', tiles: [{ row: 0, col: 1 }], animalType: null, animalCount: 0 }]
      space(state, 'forest').resources.wood = 2
    }, { playerCount: 1 })
    session.takeAction(0, 'major-improvement')
    expect(session.resolveChoice(0, mill('Wood')).ok).toBe(true)
    expect(onMill(session, 0, 'Wood')).toEqual({ food: 1 })
    expect(space(session.state, 'forest').gainPerRound).toMatchObject({ wood: 2 })
    session.state.players[0]!.cardStates[mill('Wood')] = { counters: {} }
    passTurn(session)
    const before = goods(session, 0)
    expect(session.takeAction(0, 'forest').ok).toBe(true)
    expect(gained(session, 0, before)).toMatchObject({ wood: 2 })
    expect(onMill(session, 0, 'Wood')).toEqual({})
  })

  it('holds no mills without the variant', () => {
    const session = game(() => {}, { enableIrrigation: false })
    expect(getAvailableMajorImprovementIds(session.state)).toEqual(standardMajorImprovementIds)
    expect(session.state.players.some(player => player.mills)).toBe(false)
  })
})

describe.each(irrigationVariants)('Food Press and Fermentation Vat: %s', (_name, options) => {
  it.each([
    ['FoodPress', { clay: 2 }, 1, { grain: 2, vegetable: 2, fruit: 2 }],
    ['FermentationVat', { clay: 1, stone: 3 }, 3, { grain: 2, vegetable: 3, fruit: 3 }],
  ] as const)('%s: is bought, scores and turns crops into food at any time', (name, cost, points, food) => {
    const cardId = `Major_Irrigation_${name}`
    const session = game((state, player) => {
      revealRoundSpaces(state, 'major-improvement')
      Object.assign(player.resources, { wood: 0, clay: 0, reed: 0, stone: 0, ...cost, grain: 1, vegetable: 1, fruit: 1 })
    }, options)
    const opened = session.takeAction(0, 'major-improvement')
    expect(choices(opened).map(({ value }) => value)).toContain(cardId)
    finished(session.resolveChoice(0, cardId))
    expect(session.state.players[0]).toMatchObject({ improvements: [cardId], resources: { clay: 0, stone: 0 } })
    expect(getAvailableMajorImprovementIds(session.state)).not.toContain(cardId)
    const cards = session.withCtx(() => computeScores(session.state))[0]!.categories.flatMap(({ key, total }) => key === 'cards' ? [total] : [])
    expect(cards).toEqual([points])

    const owner = game((_state, player) => {
      player.improvements.push(cardId)
      Object.assign(player.resources, { grain: 1, vegetable: 1, fruit: 1 })
    }, options)
    const recipes = choices(owner.takeAnytimeAction(0, 'exchange')).flatMap(({ sourceCard, effectPreview }) =>
      sourceCard === cardId && effectPreview?.kind === 'resourceExchange' ? [[effectPreview.resourcesPaid, effectPreview.resourcesGained]] : [])
    expect(recipes).toEqual(Object.entries(food).map(([crop, amount]) => [{ [crop]: 1 }, { food: amount }]))
  })

  it.each(['FoodPress', 'FermentationVat'])('%s: turns 1 fruit into 1 cider once in each harvest', name => {
    const session = game((state, player) => {
      enterHarvestRound(state)
      player.improvements.push(`Major_Irrigation_${name}`)
      player.resources.fruit = 3
    }, options)
    const before = goods(session, 0)
    let response = session.performRoundEnd()
    let offers = 0
    for (let step = 0; step < 20 && response.interaction.stateId === 'wait'; step += 1) {
      const { request, playerIndex } = response.interaction
      if (request.kind === 'choice') {
        const accept = request.options.find(({ value }) => value !== '__skip__')
        if (accept) offers += 1
        response = session.resolveChoice(playerIndex, accept?.value ?? '__skip__')
      } else if (request.kind === 'heating') {
        response = session.resolveChoice(playerIndex, 'confirm', { fuelUsed: request.required, selections: [] })
      } else {
        expect(request.kind).toBe('feed')
        response = session.resolveChoice(playerIndex, 'confirm', { selections: [] })
      }
      expect(response.ok, response.error).toBe(true)
    }
    expect(offers).toBe(1)
    expect(gained(session, 0, before)).toMatchObject({ fruit: -1, cider: 1 })
  })
})
