import { describe, expect, it, onTestFinished } from 'vitest'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { getLogicalFields } from '../../shared/cards/helpers/card-field'
import { createWorkSession } from './_helpers/session-fixtures'
import { confirmPlayerSwitch } from './_helpers/pending-confirms'
import { playMinor, sessionOptions } from './_helpers/card-regression-session'
import { resolveNonSkipChoice, resolveSkipChoice } from './_helpers/trigger-select'

const noTill = 'M111_NoTillFarming'
const countryman = 'D175_Countryman'
const niche = 'M022_EcologicalNiche'
const peat = 'M058_PeatFertilizer'
const machine = 'M060_SowingMachine'
const pellets = 'A065_SeedPellets'
const lazy = 'A094_LazySowman'
const drill = 'D017_DrillHarrow'
const house = 'house-redevelopment'

const setup = (configure: (player: PlayerState, state: GameState) => void, playerCount = 2) => {
  const session = createWorkSession({
    options: { playerCount, enableFarmersOfTheMoor: true },
    configure: state => {
      state.round = 10
      state.roundActionOrder = state.roundActionOrder.map((_, i) => i === 5 ? house : i === 0 ? 'grain-utilization' : null)
      for (const player of state.players) {
        player.farmTerrain = []
        Object.assign(player.resources, { food: 3, clay: 2, reed: 1, grain: 0, vegetable: 0 })
      }
      configure(state.players[0]!, state)
    },
  })
  onTestFinished(() => session.dispose())
  return session
}

const fields = (full: boolean, cols = [2, 3]) =>
  cols.map(col => ({ row: 0, col, stacks: full ? [{ kind: 'grain' as const, remaining: 2 }] : [] }))

describe('Ecological Niche compares crops on all growing sites', () => {
  it.each(['grain', 'vegetable'] as const)('counts growing %s without turning the site into a field', kind => {
    for (const other of [false, true]) {
      const session = setup((player, state) => {
        player.minorHand = [niche]
        const target = state.players[other ? 1 : 0]!
        target.minorPlayed = [noTill]
        target.fields = fields(false)
        target.farmyardSpaceStates = [{
          spaceKey: '0-4', kind: 'non-field-crop-space', sourceCardId: noTill, crop: { kind, remaining: 2 },
        }]
        if (other) player.fields = [{ row: 0, col: 2, stacks: [{ kind, remaining: 1 }] }]
      })
      const result = playMinor(session, niche)
      expect(result.ok, result.error).toBe(true)
      expect(result.state.players[1]!.minorHand).toContain(niche)
      expect(result.state.players[0]!.resources.food).toBe(other ? 3 : 4)
      const target = result.state.players[other ? 1 : 0]!
      expect(getLogicalFields(target)).toHaveLength(2)
      expect(target.farmyardSpaceStates?.[0]?.crop).toEqual({ kind, remaining: 2 })
    }
  })

  it('does not count held seeds or an exhausted site', () => {
    const session = setup(player => {
      player.minorHand = [niche]
      player.minorPlayed = [noTill]
      player.fields = fields(false)
      player.resources.grain = 2
      player.farmyardSpaceStates = [{
        spaceKey: '0-4', kind: 'non-field-crop-space', sourceCardId: noTill, crop: { kind: 'grain', remaining: 0 },
      }]
    })
    const result = playMinor(session, niche)
    expect(result.state.players[1]!.minorHand).toContain(niche)
    expect(result.state.players[0]!.resources.food).toBe(3)
  })
})

describe('Countryman sows in exactly one field', () => {
  const prepare = (owner: PlayerState, full: boolean) => {
    owner.minorPlayed = [noTill]
    owner.occupationPlayed = [countryman]
    owner.fields = fields(full)
    owner.resources.grain = 2
  }

  it.each([2, 5])('skips the effect with only unused spaces (%i players)', count => {
    const session = setup(player => prepare(player, true), count)
    const result = session.takeAction(0, house)
    expect(result.state.players[0]!.houseType).toBe('clay')
    expect(result.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  })

  it('rejects a non-field submission, then sows one real field', () => {
    const session = setup(player => prepare(player, false))
    const result = resolveNonSkipChoice(session, session.takeAction(0, house))
    expect(result.interaction).toMatchObject({ request: { farm: {
      farmType: 'sow', minSelections: 1, maxSelections: 1,
      selectableFields: [{ tile: { row: 0, col: 2 } }, { tile: { row: 0, col: 3 } }],
    } } })
    const invalid = session.commitSelectionChoice(0, { crops: [{ row: 0, col: 4, crop: 'grain' }] })
    expect(invalid.ok).toBe(false)
    expect(invalid.state.players[0]!.resources.grain).toBe(2)
    const valid = session.commitSelectionChoice(0, { crops: [{ row: 0, col: 2, crop: 'grain' }] })
    expect(valid.ok, valid.error).toBe(true)
    expect(valid.state.players[0]!.resources.grain).toBe(1)
    expect(valid.state.players[0]!.fields[0]!.stacks).toEqual([{ kind: 'grain', remaining: 3 }])
  })

  it('uses the field owner when someone else renovates', () => {
    const session = setup((player, state) => {
      player.minorPlayed = [noTill]
      prepare(state.players[1]!, false)
    }, 5)
    const result = session.takeAction(0, house)
    expect(result.interaction).toMatchObject({ request: { kind: 'confirm-player-switch' } })
    const offer = confirmPlayerSwitch(session)
    expect(offer.interaction).toMatchObject({ playerIndex: 1, sourceCard: countryman })
    const sow = resolveNonSkipChoice(session, offer)
    expect(sow.interaction).toMatchObject({ playerIndex: 1, request: { farm: {
      selectableFields: [{ tile: { row: 0, col: 2 } }, { tile: { row: 0, col: 3 } }],
    } } })
    const planted = session.commitSelectionChoice(1, { crops: [{ row: 0, col: 3, crop: 'grain' }] })
    expect(planted.ok, planted.error).toBe(true)
    expect(planted.state.players[1]!.resources.grain).toBe(1)
    expect(planted.state.players[0]!.fields).toEqual([])
  })

  it('still permits No-Till Farming during an ordinary Sow action', () => {
    const session = setup(player => prepare(player, true))
    let sow = session.takeAction(0, 'grain-utilization')
    if (sow.interaction.stateId === 'wait' && sow.interaction.request.kind === 'choice') {
      sow = resolveNonSkipChoice(session, sow)
    }
    expect(sow.interaction).toMatchObject({ request: { farm: { farmType: 'sow' } } })
    const planted = session.commitSelectionChoice(0, { crops: [{ row: 0, col: 4, crop: 'grain' }] })
    expect(planted.ok, planted.error).toBe(true)
    expect(planted.state.players[0]!.farmyardSpaceStates).toMatchObject([
      { kind: 'non-field-crop-space', crop: { kind: 'grain', remaining: 3 } },
    ])
  })

  it('keeps an actual card field when the farmyard fields are full', () => {
    const session = setup(player => {
      prepare(player, true)
      player.minorPlayed.push('B068_Beanfield')
      player.resources.vegetable = 1
    })
    const result = resolveNonSkipChoice(session, session.takeAction(0, house))
    const slot = getLogicalFields(result.state.players[0]!).find(f => f.kind === 'card')!.slots[0]!.tile
    expect(result.interaction).toMatchObject({ request: { farm: {
      selectableFields: [{ tile: slot, sourceCard: 'B068_Beanfield' }],
    } } })
    const planted = session.commitSelectionChoice(0, { crops: [{ ...slot, crop: 'vegetable' }] })
    expect(planted.ok, planted.error).toBe(true)
    expect(planted.state.players[0]!.resources.vegetable).toBe(0)
  })
})

const cutPeat = (grant: string, support?: string, horses = 2) => {
  const tile = { row: 0, col: 1 }
  const session = setup((player, state) => {
    player.farmTerrain = [{ ...tile, kind: 'moor' }]
    player.minorPlayed = [grant]
    if (support === lazy) player.occupationPlayed = [support]
    else if (support === 'A132_Publican') {
      state.players[1]!.occupationPlayed = [support]
      state.players[1]!.resources.grain = 1
    } else if (support) player.minorPlayed.push(support)
    player.fields = fields(support === drill, [2, 3, 4])
    if (support === drill) player.resources.grain = 1
    if (grant === machine) {
      player.resources.horse = horses
      player.pastures = [{
        id: 'pasture-1', tiles: [{ row: 1, col: 3 }], animalType: 'horse', animalCount: horses,
      }]
    }
  })
  const special = session.state.farmersOfTheMoor!.specialActionCards.find(card => card.actions.includes('cut-peat'))!
  const result = session.takeSpecialAction(0, special.id, 'cut-peat', { tile })
  expect(result.ok, result.error).toBe(true)
  return { session, result }
}

describe.each([peat, machine])('%s checks a full Sow action after cutting peat', grant => {
  it('offers the action before Seed Pellets gives the first grain', () => {
    const { session, result } = cutPeat(grant, pellets)
    expect(result.interaction).toMatchObject({ sourceCard: grant, request: { kind: 'choice' } })
    expect(result.state.players[0]!.resources.grain).toBe(0)
    const sow = resolveNonSkipChoice(session, result)
    expect(sow.interaction).toMatchObject({ request: { farm: { farmType: 'sow' } } })
    expect(sow.state.players[0]!.resources.grain).toBe(1)
    const done = session.commitSelectionChoice(0, { crops: [{ row: 0, col: 2, crop: 'grain' }] })
    expect(done.ok, done.error).toBe(true)
    expect(done.state.players[0]!.fields[0]!.stacks).toEqual([{ kind: 'grain', remaining: 3 }])
    expect(done.state.players[0]!.resources.grain).toBe(0)
  })

  it('can decline without collecting the seed', () => {
    const { session, result } = cutPeat(grant, pellets)
    const done = resolveSkipChoice(session, result)
    expect(done.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
    expect(done.state.players[0]!.resources.grain).toBe(0)
  })

  it('allows Lazy Sowman to replace sowing even without seeds', () => {
    const { session, result } = cutPeat(grant, lazy)
    const offer = resolveNonSkipChoice(session, result)
    expect(offer.interaction).toMatchObject({ sourceCard: lazy, request: { kind: 'choice' } })
    const placed = resolveNonSkipChoice(session, offer)
    expect(placed.ok, placed.error).toBe(true)
    expect(sessionOptions(placed).length).toBeGreaterThan(0)
    expect(sessionOptions(placed).some(o => o.value === 'meeting-place')).toBe(false)
  })

  it('can pay for Drill Harrow, plow, then sow on the resulting field', () => {
    const { session, result } = cutPeat(grant, drill)
    const offer = resolveNonSkipChoice(session, result)
    expect(offer.interaction).toMatchObject({ sourceCard: drill, request: { kind: 'choice' } })
    const plow = resolveNonSkipChoice(session, offer)
    expect(plow.interaction).toMatchObject({ request: { farm: { farmType: 'plow' } } })
    const tile = { row: 0, col: 1 }
    const sow = session.commitSelectionChoice(0, { tile })
    expect(sow.interaction).toMatchObject({ request: { farm: { farmType: 'sow', selectableFields: [{ tile }] } } })
    const done = session.commitSelectionChoice(0, { crops: [{ ...tile, crop: 'grain' }] })
    expect(done.ok, done.error).toBe(true)
    expect(done.state.players[0]!.resources).toMatchObject({ grain: 0, food: 0 })
    expect(done.state.players[0]!.fields).toContainEqual({ ...tile, stacks: [{ kind: 'grain', remaining: 3 }] })
  })

  it('allows a Publican with grain to enable sowing through its own admission rule', () => {
    const { session, result } = cutPeat(grant, 'A132_Publican')
    const start = resolveNonSkipChoice(session, result)
    expect(start.interaction).toMatchObject({ request: { kind: 'confirm-player-switch' } })
    const offer = confirmPlayerSwitch(session)
    expect(offer.interaction).toMatchObject({ playerIndex: 1, sourceCard: 'A132_Publican' })
    const gift = resolveNonSkipChoice(session, offer)
    expect(gift.state.players[1]!.resources.grain).toBe(0)
    const sow = confirmPlayerSwitch(session)
    expect(sow.interaction).toMatchObject({ playerIndex: 0, request: { farm: { farmType: 'sow' } } })
    const done = session.commitSelectionChoice(0, { crops: [{ row: 0, col: 2, crop: 'grain' }] })
    expect(done.ok, done.error).toBe(true)
    expect(done.state.players[0]!.fields[0]!.stacks).toEqual([{ kind: 'grain', remaining: 3 }])
  })

  it('skips when no one can enable sowing', () => {
    const { result } = cutPeat(grant)
    expect(result.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  })
})

it('Sowing Machine still needs two horses after the action', () => {
  expect(cutPeat(machine, pellets, 1).result.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
})

it('Nature’s Fertilizer keeps its restricted target and does not grant Seed Pellets', () => {
  const tile = { row: 0, col: 1 }
  const session = setup(player => {
    player.farmTerrain = [{ ...tile, kind: 'forest' }]
    player.minorPlayed = ['M059_NaturesFertilizer', pellets]
    player.fields = fields(false, [2, 3, 4])
  })
  const special = session.state.farmersOfTheMoor!.specialActionCards.find(card => card.actions.includes('slash-and-burn'))!
  const done = session.takeSpecialAction(0, special.id, 'slash-and-burn', { tile })
  expect(done.ok, done.error).toBe(true)
  expect(done.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  expect(done.state.players[0]!.fields).toContainEqual({ ...tile, stacks: [] })
  expect(done.state.players[0]!.resources.grain).toBe(0)
})
