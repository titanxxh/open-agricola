import { describe, expect, it, onTestFinished } from 'vitest'
import type { FarmTilePosition, GameState, PlayerState } from '../../shared/contract/types'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { addFarmyardExtension } from '../../shared/domain/farm-operations'
import { writeCardExtraData } from '../../shared/cards/helpers/card-state'
import { countUnusedFarmyardSpaces } from '../../shared/domain/farmyard-usage'
import { getOwnOrdinaryFenceReserveCount } from '../../shared/domain/supply-tokens'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { createWorkSession } from './_helpers/session-fixtures'
import { sessionOptions } from './_helpers/card-regression-session'
import { resolveNonSkipChoice } from './_helpers/trigger-select'

const setup = (configure: (owner: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    options: { playerCount: 2, enableFarmersOfTheMoor: true },
    configure: state => {
      state.round = 7
      for (const player of state.players) {
        player.farmTerrain = []
        Object.assign(player.resources, { wood: 9, food: 5, stone: 1, reed: 2, grain: 0 })
      }
      configure(state.players[0]!, state)
    },
  })
  onTestFinished(() => session.dispose())
  return session
}

const extension = 'M050_FarmExtension'
const north = { row: -1, col: 2 }
const extend = (player: PlayerState, tiles = [north, { row: -1, col: 3 }]) => {
  player.minorPlayed.push(extension)
  expect(addFarmyardExtension(player, extension, tiles)).toBe(true)
}

const buy = (session: GameSession, card: string) => {
  const menu = session.takeAction(0, 'major-improvement')
  expect(sessionOptions(menu).map(o => o.value)).toContain(card)
  const result = session.resolveChoice(0, card)
  expect(result.ok, result.error).toBe(true)
  return result
}

const enterSelection = (session: GameSession, response: SessionResponse) => {
  let result = response
  for (let i = 0; i < 3 && result.interaction.stateId === 'wait' && result.interaction.request.kind === 'choice'; i++) {
    result = resolveNonSkipChoice(session, result)
  }
  return result
}

describe('Returning a stable on a signed coordinate', () => {
  it.each(['E076_LumberPile', 'D102_SampleStableMaker'])('%s returns the selected stable only', card => {
    for (const tiles of [[north, { row: -1, col: 1 }], [{ row: 0, col: -1 }, { row: 1, col: -1 }]]) {
      const target = tiles[0]!
      const kept = { row: 0, col: 1 }
      const session = setup((player, state) => {
        extend(player, tiles)
        player.stableTiles = [target, kept]
        if (card === 'D102_SampleStableMaker') {
          player.occupationPlayed = [card]
          for (const owner of state.players) markAllWorkersUsed(state, owner)
        } else player.minorHand = [card]
      })
      const result = card === 'D102_SampleStableMaker' ? session.performRoundEnd() : buy(session, card)
      const menu = enterSelection(session, result)
      expect(menu.interaction).toMatchObject({ request: { selection: { selectablePositions: expect.arrayContaining([target]) } } })
      const removed = session.commitSelectionChoice(0, { positions: [target] })
      expect(removed.ok, removed.error).toBe(true)
      expect(removed.state.players[0]!.stableTiles).toEqual([kept])
      expect(removed.state.players[0]!.resources.wood).toBe(card === 'D102_SampleStableMaker' ? 10 : 12)
    }
  })
})

describe('Counting space and field patterns on an extended farmyard', () => {
  it.each([7, 8, 9])('Sculpture checks the strict round limit with %i fields', count => {
    const card = 'D037_Sculpture'
    const session = setup(player => {
      extend(player)
      player.minorHand = [card]
      player.resources.clay = 5
      player.fields = [2, 3, 4].flatMap(col => [0, 1, 2].map(row => ({ row, col, stacks: [] }))).slice(0, count)
    })
    expect(countUnusedFarmyardSpaces(session.state.players[0]!)).toBe(15 - count)
    const menu = session.takeAction(0, 'major-improvement')
    expect(sessionOptions(menu).some(o => o.value === card)).toBe(count === 9)
    const result = session.resolveChoice(0, card)
    expect(result.ok).toBe(count === 9)
    expect(result.state.players[0]!.resources.stone).toBe(count === 9 ? 0 : 1)
  })

  it('Sculpture counts occupied Moor terrain and blocked spaces', () => {
    const card = 'D037_Sculpture'
    const session = setup(player => {
      extend(player)
      player.minorHand = [card]
      player.fields = [2, 3].flatMap(col => [0, 1, 2].map(row => ({ row, col, stacks: [] })))
      player.farmTerrain = [{ row: 0, col: 4, kind: 'moor' }, { row: 1, col: 4, kind: 'forest' }]
      player.farmyardSpaceStates = [{
        spaceKey: '2-4', sourceCardId: 'M064_FamilyBurialPlot', kind: 'blocked-farmyard-space', blocksPlacement: true,
      }]
    })
    expect(countUnusedFarmyardSpaces(session.state.players[0]!)).toBe(6)
    expect(buy(session, card).state.players[0]!.minorPlayed).toContain(card)
  })

  const fields = (positions: FarmTilePosition[]) => positions.map(tile => ({ ...tile, stacks: [] }))
  const elbow = [north, { row: 0, col: 2 }, { row: 0, col: 3 }]

  it('Farm Hand builds across the new edge and rejects a shifted intersection', () => {
    const session = setup(player => {
      extend(player)
      player.occupationPlayed = ['B085_FarmHand']
      player.fields = fields([...elbow, { row: -1, col: 3 }])
    })
    const menu = session.takeAction(0, 'farm-expansion')
    const stables = sessionOptions(menu).find(o => o.labelKey === 'actions.stables.name')
    expect(stables).toBeDefined()
    const start = session.resolveChoice(0, stables!.value)
    expect(start.interaction).toMatchObject({ request: { farm: { specialStablePositions: [north] } } })
    expect(session.commitSelectionChoice(0, { specialStable: { row: -2, col: 2 } }).ok).toBe(false)
    const built = session.commitSelectionChoice(0, { specialStable: north })
    expect(built.ok, built.error).toBe(true)
    expect(built.state.players[0]!.cardStates.B085_FarmHand?.extraData?.position).toEqual(north)
  })

  it('Zigzag Harrow recognises an L across the old edge and plows only a valid completion', () => {
    const card = 'D001_ZigzagHarrow'
    const session = setup(player => {
      extend(player)
      player.resources.wood = 1
      player.minorHand = [card]
      player.fields = fields(elbow)
    })
    const target = { row: 1, col: 3 }
    const plow = enterSelection(session, buy(session, card))
    expect(plow.interaction).toMatchObject({ request: { farm: { selectableTiles: [target] } } })
    expect(session.commitSelectionChoice(0, { tile: { row: -1, col: 1 } }).ok).toBe(false)
    const built = session.commitSelectionChoice(0, { tile: target })
    expect(built.ok, built.error).toBe(true)
    expect(built.state.players[0]!.fields).toContainEqual({ ...target, stacks: [] })
    expect(built.state.players[0]!.resources.wood).toBe(0)
    expect(built.state.players[1]!.minorHand).toContain(card)
  })
})

describe('Competing uses of the same Moor space', () => {
  it.each([0, 2])('Family Burial Plot checks placement with %i crops left on a non-field space', remaining => {
    const card = 'M064_FamilyBurialPlot'
    const tile = { row: 0, col: 3 }
    const session = setup(player => {
      player.houseType = 'stone'
      player.minorHand = [card]
      player.minorPlayed = ['M111_NoTillFarming']
      player.fields = [0, 1].map(col => ({ row: 0, col, stacks: [] }))
      if (remaining) player.farmyardSpaceStates = [{
        spaceKey: '0-3', sourceCardId: 'M111_NoTillFarming', kind: 'non-field-crop-space',
        crop: { kind: 'grain', remaining },
      }]
      player.resources.clay = 5
    })
    const prompt = enterSelection(session, buy(session, card))
    const interaction = prompt.interaction
    if (interaction.stateId !== 'wait' || !('selection' in interaction.request)) throw new Error('Expected farm position')
    const selection = interaction.request.selection
    if (selection?.kind !== 'farm-position') throw new Error('Expected farm position')
    expect(selection.selectablePositions.some(p => p.row === tile.row && p.col === tile.col)).toBe(!remaining)
    const result = session.commitSelectionChoice(0, { positions: [tile] })
    expect(result.ok).toBe(!remaining)
    if (remaining) {
      expect(result.state.players[0]!.farmyardSpaceStates).toMatchObject([{ crop: { kind: 'grain', remaining } }])
      expect(session.commitSelectionChoice(0, { positions: [{ row: 0, col: 4 }] }).ok).toBe(true)
    } else {
      expect(result.state.players[0]!.farmyardSpaceStates).toMatchObject([{ spaceKey: '0-3', blocksPlacement: true }])
    }
  })

  const reserve = 'M038_NatureReserve'
  const archaeology = 'M070_MoorArchaeology'

  it.each([reserve, archaeology])('%s resolves first after the last moor is cut', first => {
    const tile = { row: 0, col: 1 }
    const session = setup(player => {
      player.minorPlayed = first === reserve ? [reserve, archaeology] : [archaeology, reserve]
      player.houseType = 'clay'
      player.farmTerrain = [{ ...tile, kind: 'moor' }]
      player.pastures = [{ id: 'pasture-1', tiles: [{ row: 0, col: 0 }], animalType: null, animalCount: 0 }]
      player.fenceSegments = ['H-0-0', 'H-1-0', 'V-0-0', 'V-0-1', 'H-0-1', 'H-1-1', 'V-0-2']
        .map(edge => ({ edge, type: 'fence', source: { kind: 'own', ownerPlayerId: player.id } }))
      writeCardExtraData(player, reserve, 'natureReserveTiles', [tile])
    })
    const special = session.state.farmersOfTheMoor!.specialActionCards.find(card => card.actions.includes('cut-peat'))!
    const fences = session.withCtx(() => getOwnOrdinaryFenceReserveCount(session.state.players[0]!))
    let result = session.takeSpecialAction(0, special.id, 'cut-peat', { tile })
    for (let i = 0; i < 7; i++) {
      const options = sessionOptions(result)
      if (!options.length) break
      const next = options.find(o => o.sourceCard === first || o.value === first)
        ?? options.find(o => !o.value.startsWith('__') && !o.disabled)
      if (!next) break
      result = session.resolveChoice(0, next.value)
      expect(result.ok, result.error).toBe(true)
    }
    const player = result.state.players[0]!
    expect(player.farmTerrain).toEqual([])
    const blocked = player.farmyardSpaceStates?.filter(s => s.spaceKey === '0-1' && s.blocksPlacement) ?? []
    expect(blocked).toHaveLength(first === archaeology ? 1 : 0)
    expect(player.pastures).toHaveLength(first === reserve ? 2 : 1)
    expect(session.withCtx(() => getOwnOrdinaryFenceReserveCount(player))).toBe(fences - blocked.length)
    expect(result.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
    expect(player.cardStates[reserve]?.extraData?.natureReserveTiles ?? []).toEqual([])
    if (first === archaeology) expect(blocked[0]).toMatchObject({ sourceCardId: archaeology, bonusVp: 1 })
    else expect(player.pastures.at(-1)?.tiles).toEqual([tile])
  })
})
