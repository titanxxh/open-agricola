import assert from 'node:assert/strict'
import { afterEach, describe, expect, it } from 'vitest'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { getLogicalFields } from '../../shared/cards/helpers/card-field'
import { computeAnimalZones } from '../../shared/domain/animal-zones'
import { markAllWorkersUsed, setWorkersAtHome } from '../../shared/domain/player'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { createWorkSession } from './_helpers/session-fixtures'
import { autoAdvanceRoundEnd } from './_helpers/round-end'

// B072 sown pastures are fields: cards that read fields see them, and their crops score.
// M111 planted spaces are not fields (2018 text: "not considered fields but still unused").
const LOVE = 'B072_LoveforAgriculture'
const CART = 'CFL001_FarmCart'
const TINSMITH = 'B115_TinsmithMaster'
const NO_TILL = 'M111_NoTillFarming'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

type Stack = { kind: 'grain' | 'vegetable'; remaining: number }
const PASTURE = { row: 2, col: 2 }
const SECOND_PASTURE = { row: 2, col: 3 }

function game(round: number, configure: (state: GameState, player: PlayerState) => void) {
  const session = createWorkSession({ seed: 72, configure: state => {
    state.round = round
    const grain = state.roundActionOrder.indexOf('grain-utilization')
    assert(grain >= 0)
    state.roundActionOrder[grain] = state.roundActionOrder[0]!
    state.roundActionOrder[0] = 'grain-utilization'
    for (const player of state.players) {
      player.resources.food = 12
      Object.assign(player.resources, { grain: 0, vegetable: 0, wood: 0, stone: 0 })
      player.fields = []
      setWorkersAtHome(state, player, player === state.players[0] ? 2 : 0)
    }
    const player = state.players[0]!
    player.pastures = [{ id: 'love', tiles: [PASTURE], animalType: null, animalCount: 0 }]
    configure(state, player)
  } })
  sessions.push(session)
  return session
}

const plant = (player: PlayerState, stacks: Stack[]) => {
  player.cardStates[LOVE] = { extraData: { farmyardFields: [{ ...PASTURE, stacks }] } }
}
const planted = (response: SessionResponse) =>
  response.state.players[0]!.cardStates[LOVE]?.extraData?.farmyardFields
/** What the opponent's client receives to draw the pasture crops. */
const publicCrops = (session: GameSession, response: SessionResponse) =>
  session.buildSyncPayload(response, ['p2']).state.players[0]!.cardStatePresentation[LOVE]?.farmyardCrops
const noTillSpace = (row: number, col: number, kind: Stack['kind']) => ({
  spaceKey: `${row}-${col}`, sourceCardId: NO_TILL, kind: 'non-field-crop-space' as const, crop: { kind, remaining: 2 },
})
const atEnd = (state: GameState) => state.players.forEach(player => markAllWorkersUsed(state, player))
const quantity = (response: SessionResponse, key: string) =>
  response.scores?.[0]?.categories.find(category => category.key === key)?.quantity

function sowOptions(response: SessionResponse) {
  expect(response.ok, response.error).toBe(true)
  const interaction = response.interaction
  assert(interaction.stateId === 'wait' && interaction.request.kind === 'farm-select'
    && interaction.request.farm.farmType === 'sow', JSON.stringify(interaction))
  return interaction.request.farm.selectableFields
}

describe('B072 sown pastures as logical fields', () => {
  it('Farm Cart adds the opposite crop below a sown pasture, which then reaps its top and scores both crops', () => {
    const session = game(4, (_state, player) => {
      player.minorPlayed = [LOVE, CART]
      player.fields = [{ row: 0, col: 0, stacks: [] }]
      player.resources.vegetable = 1
      plant(player, [{ kind: 'grain', remaining: 2 }])
    })
    const options = sowOptions(session.takeAction(0, 'grain-utilization'))
    expect(options).toContainEqual(expect.objectContaining({ tile: PASTURE, allowedCrops: ['vegetable'] }))

    const sown = session.commitSelectionChoice(0, { crops: [{ ...PASTURE, crop: 'vegetable' }] })
    expect(sown.ok, sown.error).toBe(true)
    expect(sown.state.players[0]!.resources).toMatchObject({ grain: 0, vegetable: 0 })
    expect(planted(sown)).toEqual([{ ...PASTURE, stacks: [{ kind: 'vegetable', remaining: 2 }, { kind: 'grain', remaining: 2 }] }])
    expect(publicCrops(session, sown))
      .toEqual([{ ...PASTURE, stacks: [{ kind: 'vegetable', remaining: 2 }, { kind: 'grain', remaining: 2 }] }])
    expect(sown.state.players[0]!.fields).toEqual([{ row: 0, col: 0, stacks: [] }])
    expect(quantity(sown, 'grains')).toBe(2)
    expect(quantity(sown, 'vegetables')).toBe(2)

    atEnd(session.state)
    const harvest = autoAdvanceRoundEnd(session)
    expect(harvest.state.players[0]!.resources.grain).toBe(1)
    expect(planted(harvest)).toEqual([{ ...PASTURE, stacks: [{ kind: 'vegetable', remaining: 2 }, { kind: 'grain', remaining: 1 }] }])
  })

  it('Farm Cart offers no unsown pasture and no three-space pasture', () => {
    const session = game(4, (_state, player) => {
      player.minorPlayed = [LOVE, CART]
      player.pastures.push({ id: 'big', tiles: [{ row: 1, col: 2 }, { row: 1, col: 3 }, { row: 1, col: 4 }], animalType: null, animalCount: 0 })
      player.fields = [{ row: 0, col: 0, stacks: [] }]
      Object.assign(player.resources, { grain: 1, vegetable: 1 })
    })
    const options = sowOptions(session.takeAction(0, 'grain-utilization'))
    // The unsown pasture is offered only as a Love for Agriculture sowing target for either crop.
    expect(options.find(option => option.tile.row === PASTURE.row && option.tile.col === PASTURE.col)?.allowedCrops)
      .toEqual(['grain', 'vegetable'])
    expect(options.some(option => option.tile.row === 1)).toBe(false)
  })

  it.each([[true, 4], [false, 3]])('Tinsmith Master offers its extra grain when sowing a pasture (accept %s)', (accept, remaining) => {
    const session = game(3, (_state, player) => {
      player.minorPlayed = [LOVE]
      player.occupationPlayed = [TINSMITH]
      player.resources.grain = 1
    })
    sowOptions(session.takeAction(0, 'grain-utilization'))
    const bonus = session.commitSelectionChoice(0, { crops: [{ ...PASTURE, crop: 'grain' }] })
    expect(bonus.interaction).toMatchObject({ promptParams: { triggerCardId: TINSMITH } })
    const result = session.commitSelectionChoice(0, { positions: accept ? [PASTURE] : [] })
    expect(result.ok, result.error).toBe(true)
    expect(result.state.players[0]!.resources.grain).toBe(0)
    expect(planted(result)).toEqual([{ ...PASTURE, stacks: [{ kind: 'grain', remaining }] }])
  })

  it.each(['CFL023_CarrotMuseum', 'D079_CarrotMuseum'])('%s counts a sown vegetable pasture but no unsown pasture or No-Till space', museum => {
    const session = game(8, (state, player) => {
      player.minorPlayed = [museum, LOVE, NO_TILL]
      player.pastures.push({ id: 'empty', tiles: [SECOND_PASTURE], animalType: null, animalCount: 0 })
      player.fields = [{ row: 0, col: 1, stacks: [{ kind: 'vegetable', remaining: 2 }] }]
      player.farmyardSpaceStates = [noTillSpace(1, 4, 'vegetable')]
      plant(player, [{ kind: 'vegetable', remaining: 2 }])
      atEnd(state)
    })
    const result = autoAdvanceRoundEnd(session)
    expect(result.state.round).toBe(9)
    expect(result.state.players[0]!.resources).toMatchObject({ stone: 2, wood: 0 })
  })

  it('scores pasture crops as grain but not the pasture as a field tile, and restores capacity once reaped empty', () => {
    const session = game(4, (state, player) => {
      player.minorPlayed = [LOVE]
      player.fields = [{ row: 0, col: 0, stacks: [{ kind: 'grain', remaining: 1 }] }]
      player.resources.grain = 1
      plant(player, [{ kind: 'grain', remaining: 1 }])
      atEnd(state)
    })
    const before = session.getState()
    expect(quantity(before, 'grains')).toBe(3)
    expect(quantity(before, 'fields')).toBe(1)
    expect(quantity(before, 'pastures')).toBe(1)
    expect(session.withCtx(() => computeAnimalZones(before.state.players[0]!, before.state))
      .find(zone => zone.id === 'love')?.capacity).toBe(1)

    const harvest = autoAdvanceRoundEnd(session)
    expect(harvest.state.players[0]!.resources.grain).toBe(3)
    expect(planted(harvest)).toEqual([])
    expect(publicCrops(session, harvest)).toEqual([])
    expect(session.withCtx(() => getLogicalFields(harvest.state.players[0]!)).map(field => field.id)).toEqual(['farmyard:0:0'])
    expect(session.withCtx(() => computeAnimalZones(harvest.state.players[0]!, harvest.state))
      .find(zone => zone.id === 'love')?.capacity).toBe(2)
  })
})

describe('M111 planted spaces are not fields', () => {
  it('stays out of logical fields, Farm Cart targets and crop scoring', () => {
    const session = game(4, (_state, player) => {
      player.minorPlayed = [NO_TILL, CART]
      player.pastures = []
      player.fields = [{ row: 0, col: 0, stacks: [] }]
      player.farmyardSpaceStates = [noTillSpace(1, 3, 'grain'), noTillSpace(1, 4, 'vegetable')]
      player.resources.vegetable = 1
    })
    const before = session.getState()
    expect(session.withCtx(() => getLogicalFields(before.state.players[0]!)).map(field => field.id)).toEqual(['farmyard:0:0'])
    expect(quantity(before, 'grains')).toBe(0)
    expect(quantity(before, 'vegetables')).toBe(1)
    const options = sowOptions(session.takeAction(0, 'grain-utilization'))
    expect(options.some(option => option.tile.row === 1 && (option.tile.col === 3 || option.tile.col === 4))).toBe(false)
  })
})
