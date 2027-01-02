import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { FarmTilePosition, GameState, PlayerState } from '../../shared/contract/types'
import { answerHarvest, enterHarvestRound, irrigationVariants, mill, ownMill } from './_helpers/irrigation-fixtures'
import { revealRoundSpaces } from './_helpers/session-fixtures'
import {
  at, changedGoods, disposeIrrigationSessions, expectReactions, expectSameAfterUndoAndRestore, expectTurnEnd, farmer, irrigationGame,
  manualOrderGame, react, restored,
} from './_helpers/irrigation-card-session'
import { accept, field, ok, waiting } from './_helpers/single-card-session'

const CARD_ID = 'W108_BeatenPath'
afterEach(disposeIrrigationSessions)

const onMill = (session: GameSession, name: string, seat = 0) =>
  Object.fromEntries(Object.entries(farmer(session, seat).cardStates[mill(name)]?.counters ?? {}).filter(([, amount]) => amount > 0))
const edgesAround = ({ row, col }: FarmTilePosition) => [`H-${row}-${col}`, `H-${row + 1}-${col}`, `V-${row}-${col}`, `V-${row}-${col + 1}`]

describe.each(irrigationVariants)('W108 Beaten Path: %s', (_name, options) => {
  const game = (configure: (state: GameState, player: PlayerState) => void) => irrigationGame((state, player) => {
    player.minorPlayed = [CARD_ID]
    revealRoundSpaces(state, 'fencing')
    configure(state, player)
  }, options)
  const plow = (session: GameSession, tile: FarmTilePosition): SessionResponse => {
    ok(session.takeAction(0, 'farmland'))
    return ok(session.commitSelectionChoice(0, { tile }))
  }
  const fence = (session: GameSession, edges: string[]): SessionResponse => {
    ok(session.takeAction(0, 'fencing'))
    return ok(session.commitSelectionChoice(0, { edges }))
  }

  it('positive: a new field beside a mill brings in all goods of that mill only', () => {
    const session = game(state => {
      ownMill(state, 0, 'Pug', 'clay-pit', { goods: { food: 2, clay: 1 } })
      ownMill(state, 0, 'Fiber', 'reed-bank', { tile: at(2, 4), goods: { food: 1 } })
    })
    const gained = changedGoods(session)
    expectTurnEnd(plow(session, at(0, 3)))
    expect(gained()).toEqual({ food: 2, clay: 1 })
    expect(onMill(session, 'Pug')).toEqual({})
    expect(onMill(session, 'Fiber')).toEqual({ food: 1 })
  })

  it('positive: one field beside two mills brings in both', () => {
    const session = game(state => {
      ownMill(state, 0, 'Pug', 'clay-pit', { goods: { food: 1 } })
      ownMill(state, 0, 'Fiber', 'reed-bank', { tile: at(2, 4), goods: { food: 2, reed: 1 } })
    })
    const gained = changedGoods(session)
    expectTurnEnd(plow(session, at(1, 4)))
    expect(gained()).toEqual({ food: 3, reed: 1 })
  })

  it('positive: a new pasture beside a mill', () => {
    const session = game((state, player) => {
      player.resources.wood = 4
      ownMill(state, 0, 'Pug', 'clay-pit', { goods: { food: 2 } })
    })
    const gained = changedGoods(session)
    expectTurnEnd(fence(session, edgesAround(at(0, 3))))
    expect(gained()).toEqual({ food: 2, wood: -4 })
  })

  const divisible = (wood: number) => game((state, player) => {
    player.resources.wood = wood
    player.fenceSegments = ['H-0-2', 'H-0-3', 'H-1-2', 'H-1-3', 'V-0-2', 'V-0-4'].map(edge => ({ edge, type: 'fence' as const }))
    player.pastures = [{ id: 'pasture-1', tiles: [at(0, 2), at(0, 3)], animalType: null, animalCount: 0 }]
    ownMill(state, 0, 'Pug', 'clay-pit', { goods: { food: 2 } })
    ownMill(state, 0, 'Fiber', 'reed-bank', { tile: at(2, 4), goods: { food: 1 } })
  })

  it('negative: dividing an old pasture beside a mill costs the fence and keeps the goods', () => {
    const divided = divisible(1)
    const more = changedGoods(divided)
    expectTurnEnd(fence(divided, ['V-0-3']))
    expect(farmer(divided).pastures).toHaveLength(2)
    expect(more()).toEqual({ wood: -1 })
    expect(onMill(divided, 'Pug')).toEqual({ food: 2 })
  })

  it('positive: dividing together with a new pasture checks only the new pasture', () => {
    const elsewhere = divisible(6)
    const gained = changedGoods(elsewhere)
    expectTurnEnd(fence(elsewhere, ['V-0-3', 'V-1-3', 'V-1-4', 'V-2-3', 'V-2-4', 'H-3-3']))
    expect(farmer(elsewhere).pastures).toHaveLength(3)
    expect(gained()).toEqual({ food: 1, wood: -6 })
    expect([onMill(elsewhere, 'Pug'), onMill(elsewhere, 'Fiber')]).toEqual([{ food: 2 }, {}])
  })

  it('unloads a mill once when two newly enclosed tiles touch it', () => {
    const twice = divisible(8)
    const more = changedGoods(twice)
    expectTurnEnd(fence(twice, ['V-0-3', 'H-1-4', 'V-1-5', 'H-2-4', 'V-2-4', 'H-3-3', 'V-2-3', 'V-1-3']))
    expect(more()).toEqual({ food: 3, wood: -8 })
    expect([onMill(twice, 'Pug'), onMill(twice, 'Fiber')]).toEqual([{}, {}])
  })

  it('positive: a canal among the goods is built at once for free, also after undo and in a restored session', () => {
    const session = game(state => ownMill(state, 0, 'Drainage', 'irrigation', { goods: { food: 2, canal: 1 } }))
    expectSameAfterUndoAndRestore(session, () => plow(session, at(0, 3)), (entry, response) => {
      expect(waiting(response).request).toMatchObject({ kind: 'farm-select', farm: { farmType: 'canal', maxSelections: 1 } })
      expectTurnEnd(entry.commitSelectionChoice(0, { edges: ['H-1-4'] }))
      expect(farmer(entry)).toMatchObject({ canals: ['H-1-4'], resources: { food: 22, wood: 0 } })
      expect(onMill(entry, 'Drainage')).toEqual({})
    })
    expect(onMill(session, 'Drainage')).toEqual({ food: 2, canal: 1 })
  })

  it('positive: loses the canal when the supply is empty', () => {
    const session = game(state => {
      ownMill(state, 0, 'Drainage', 'irrigation', { goods: { food: 2, canal: 1 } })
      state.players[1]!.canals = Array.from({ length: 60 }, (_, index) => `H-${index}-0`)
    })
    expectTurnEnd(plow(session, at(0, 3)))
    expect(onMill(session, 'Drainage')).toEqual({})
    expect(farmer(session).canals).toEqual([])
  })

  it('positive: the wild boar of the Wood Mill needs a place on the farm', () => {
    const session = game(state => ownMill(state, 0, 'Wood', 'forest', { goods: { food: 2, boar: 1 } }))
    expect(waiting(plow(session, at(0, 3))).request.kind).toBe('animal-reorg')
    expect(farmer(session).resources).toMatchObject({ food: 22, boar: 1 })
  })

  const visit = (session: GameSession, seat: number, spaceId = 'clay-pit'): SessionResponse => {
    session.state.actionSpaces.find(({ id }) => id === spaceId)!.resources.clay = 2
    return session.takeAction(seat, spaceId)
  }

  it('negative: a mill that the card emptied gets no new goods before the next harvest', () => {
    const session = game(state => ownMill(state, 0, 'Pug', 'clay-pit', { level: 3, goods: { food: 2, clay: 1 } }))
    expectTurnEnd(plow(session, at(0, 3)))
    ok(session.resolveChoice(1, 'confirm'))
    for (const entry of [restored(session), session]) {
      expectTurnEnd(visit(entry, 1))
      expect(onMill(entry, 'Pug')).toEqual({})
    }

    const ownUse = game((state, player) => {
      player.minorPlayed.push('W039_MillwrightsTools')
      ownMill(state, 0, 'Pug', 'clay-pit', { level: 3, goods: { food: 2, clay: 1 } })
    })
    expectTurnEnd(plow(ownUse, at(0, 3)))
    ok(ownUse.resolveChoice(1, 'confirm'))
    ok(ownUse.takeAction(1, 'day-laborer'))
    ok(ownUse.resolveChoice(0, 'confirm'))
    expectTurnEnd(visit(ownUse, 0))
    expect(onMill(ownUse, 'Pug')).toEqual({})
  })

  it.each([[5, 7, {}], [4, 5, { food: 2, clay: 1 }], [5, 8, { food: 2, clay: 1 }]])(
    'counts the harvest cycle: emptied in round %i, visited in round %i', (emptiedInRound, round, goods) => {
      const session = game((state, player) => {
        state.round = round
        ownMill(state, 0, 'Pug', 'clay-pit', { level: 3 })
        player.cardStates[mill('Pug')] = { extraData: { emptiedInRound } }
      })
      ok(session.takeAction(0, 'day-laborer'))
      ok(session.resolveChoice(1, 'confirm'))
      expectTurnEnd(visit(session, 1))
      expect(onMill(session, 'Pug')).toEqual(goods)
    })

  it('positive: the same mill gets goods again after the harvest', () => {
    const session = game((state, player) => {
      enterHarvestRound(state, 7)
      ownMill(state, 0, 'Pug', 'clay-pit', { level: 3 })
      player.cardStates[mill('Pug')] = { extraData: { emptiedInRound: 5 } }
    })
    answerHarvest(session)
    expect(session.state.round).toBe(8)
    ok(session.takeAction(0, 'day-laborer'))
    ok(session.resolveChoice(1, 'confirm'))
    expectTurnEnd(visit(session, 1))
    expect(onMill(session, 'Pug')).toEqual({ food: 2, clay: 1 })
  })

  it('shares its window with G107_FarmOverseer', () => {
    const session = manualOrderGame((state, player) => {
      player.minorPlayed = [CARD_ID]
      player.occupationPlayed = ['G107_FarmOverseer']
      player.stableTiles = [at(2, 2)]
      ownMill(state, 0, 'Pug', 'clay-pit', { goods: { food: 2 } })
    }, options)
    const offered = plow(session, at(0, 3))
    expectReactions(offered, [CARD_ID, 'G107_FarmOverseer'])
    expectTurnEnd(react(session, offered, 'G107_FarmOverseer'))
    expect(farmer(session).resources.food).toBe(23)
  })

  const plowAnytime = (session: GameSession, cardId: string, tile: FarmTilePosition, discarded?: FarmTilePosition): SessionResponse => {
    let response = ok(session.takeAnytimeAction(0, cardId))
    if (discarded) response = ok(session.commitSelectionChoice(0, { positions: [discarded] }))
    expect(waiting(response).request).toMatchObject({ kind: 'farm-select', farm: { farmType: 'plow' } })
    return ok(session.commitSelectionChoice(0, { tile }))
  }
  const keepAnimals = (session: GameSession, response: SessionResponse): SessionResponse => {
    const { request } = waiting(response)
    if (request.kind !== 'animal-reorg') throw new Error(request.kind)
    return ok(session.resolveChoice(0, 'confirm', { zones: request.zones }))
  }

  it('empties a mill once when an anytime plow comes between two mills that are being emptied', () => {
    const harvest = irrigationGame((state, player) => {
      enterHarvestRound(state)
      player.minorPlayed = [CARD_ID, 'C018_RollOverPlow']
      player.fields = [field(0, 1, 'grain', 3), field(0, 2, 'grain', 3), field(0, 3, 'grain', 3), field(1, 3, 'grain', 3)]
      ownMill(state, 0, 'Wood', 'forest', { tile: at(1, 4), goods: { food: 2, boar: 1 } })
      ownMill(state, 0, 'Pug', 'clay-pit', { tile: at(2, 4), goods: { food: 2, clay: 1 } })
    }, options)
    ok(harvest.performRoundEnd())
    const reaped = changedGoods(harvest)
    const waitingAgain = plowAnytime(harvest, 'C18-roll-over-plow-anytime', at(2, 3), at(0, 1))
    expect(reaped()).toMatchObject({ food: 2, clay: 1 })
    answerHarvest(harvest, keepAnimals(harvest, waitingAgain))
    expect(harvest.state.round).toBe(5)
    ok(harvest.takeAction(0, 'day-laborer'))
    ok(harvest.resolveChoice(1, 'confirm'))
    expectTurnEnd(visit(harvest, 1))
    expect(onMill(harvest, 'Pug')).toMatchObject({ food: expect.any(Number) })

    const work = game((state, player) => {
      player.minorPlayed.push('F079_ParkCemetery')
      player.fields = [field(0, 2), field(1, 2)]
      ownMill(state, 0, 'Wood', 'forest', { tile: at(1, 4), goods: { food: 2, boar: 1 } })
      ownMill(state, 0, 'Pug', 'clay-pit', { tile: at(2, 3), goods: { food: 2, clay: 1 } })
    })
    plow(work, at(1, 3))
    expectTurnEnd(keepAnimals(work, plowAnytime(work, 'F079_ParkCemetery-plow', at(2, 2))))
    expect(farmer(work).resources).toMatchObject({ food: 24, clay: 1 })
    expect([onMill(work, 'Wood'), onMill(work, 'Pug')]).toEqual([{}, {}])
  })

  it('builds each stored canal once, also when a field made meanwhile empties the next mill', () => {
    const session = irrigationGame((state, player) => {
      enterHarvestRound(state)
      player.minorPlayed = [CARD_ID, 'W059_WaterWheel']
      ownMill(state, 0, 'Furrow', 'farmland')
      ownMill(state, 0, 'Brine', 'fishing', { tile: at(1, 4), goods: { food: 2, canal: 1 } })
      ownMill(state, 0, 'Drainage', 'irrigation', { tile: at(2, 4), goods: { food: 2, canal: 1 } })
      player.canals = ['H-1-4', 'V-0-4']
    }, options)
    ok(session.performRoundEnd())
    accept(session, ok(session.commitSelectionChoice(0, { edges: ['H-0-4'] })))
    const next = ok(session.commitSelectionChoice(0, { tile: at(2, 3) }))
    expect(waiting(next).request).toMatchObject({ kind: 'farm-select', farm: { farmType: 'canal', maxSelections: 1 } })
    answerHarvest(session, ok(session.commitSelectionChoice(0, { edges: ['H-1-3'] })))
    expect(farmer(session).canals).toEqual(['H-1-4', 'V-0-4', 'H-0-4', 'H-1-3'])
    expect([onMill(session, 'Brine'), onMill(session, 'Drainage')]).toEqual([{}, {}])
  })

  it('asks for no order when the goods need no decision', () => {
    const harvest = irrigationGame((state, player) => {
      enterHarvestRound(state)
      player.minorPlayed = ['C054_MarketBooth']
      player.resources.grain = 2
      ownMill(state, 0, 'Pug', 'clay-pit', { goods: { food: 2, clay: 1 } })
    }, options)
    expectReactions(harvest.performRoundEnd(), ['C054_MarketBooth'])
    expect(onMill(harvest, 'Pug')).toEqual({})

    const work = game((state, player) => {
      player.minorPlayed.push('C080_RockyTerrain')
      ownMill(state, 0, 'Pug', 'clay-pit', { goods: { food: 2, clay: 1 } })
    })
    expectReactions(plow(work, at(0, 3)), ['C080_RockyTerrain'])
    expect(onMill(work, 'Pug')).toEqual({})
  })

  it('gives the step back when a nested building takes the last canal of the supply', () => {
    const session = game((state, player) => {
      player.minorPlayed.push('F079_ParkCemetery')
      player.fields = [field(0, 2), field(2, 2)]
      ownMill(state, 0, 'Brine', 'fishing', { tile: at(0, 4), goods: { food: 1, canal: 1 } })
      ownMill(state, 0, 'Drainage', 'irrigation', { tile: at(2, 4), goods: { food: 1, canal: 1 } })
      state.players[1]!.canals = Array.from({ length: 59 }, (_, index) => `H-${index}-0`)
    })
    plow(session, at(0, 3))
    plowAnytime(session, 'F079_ParkCemetery-plow', at(2, 3))
    const left = ok(session.commitSelectionChoice(0, { edges: ['H-2-4'] }))
    expect(waiting(left).request).toMatchObject({ kind: 'farm-select', farm: { farmType: 'canal', maxSelections: 0 } })
    expect(waiting(ok(session.undoStep(0))).request).toMatchObject({ farm: { farmType: 'canal', maxSelections: 1 } })
  })

  it('negative: nothing beside no mill, beside an empty mill, for old pastures or without the card in play', () => {
    const far = game(state => ownMill(state, 0, 'Pug', 'clay-pit', { goods: { food: 2 } }))
    expectTurnEnd(plow(far, at(1, 3)))
    expect(onMill(far, 'Pug')).toEqual({ food: 2 })

    const empty = game(state => ownMill(state, 0, 'Pug', 'clay-pit'))
    expectTurnEnd(plow(empty, at(0, 3)))
    expect(farmer(empty).cardStates[CARD_ID]).toBeUndefined()

    const oldPasture = game((state, player) => {
      player.resources.wood = 4
      player.fenceSegments = edgesAround(at(0, 3)).map(edge => ({ edge, type: 'fence' as const }))
      player.pastures = [{ id: 'pasture-1', tiles: [at(0, 3)], animalType: null, animalCount: 0 }]
      ownMill(state, 0, 'Pug', 'clay-pit', { goods: { food: 2 } })
    })
    expectTurnEnd(fence(oldPasture, ['H-0-2', 'H-1-2', 'V-0-2']))
    expect(onMill(oldPasture, 'Pug')).toEqual({ food: 2 })

    const inHand = game((state, player) => {
      player.minorPlayed = []
      player.minorHand = [CARD_ID]
      state.players[1]!.minorPlayed = [CARD_ID]
      player.fields = [field(1, 3)]
      ownMill(state, 0, 'Pug', 'clay-pit', { goods: { food: 2 } })
      ownMill(state, 1, 'Fiber', 'reed-bank', { goods: { food: 2 } })
    })
    expectTurnEnd(plow(inHand, at(0, 3)))
    expect([onMill(inHand, 'Pug'), onMill(inHand, 'Fiber', 1)]).toEqual([{ food: 2 }, { food: 2 }])
  })
})
