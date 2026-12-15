import { afterEach, describe, expect, it } from 'vitest'
import { getCardDefinitionById } from '../../shared/cards/helpers/card-type'
import { recordRoundPlacement } from '../../shared/cards/helpers/round-placement'
import { emptyResources } from '../../shared/contract/state-constants'
import type { GameState, Resource } from '../../shared/contract/types'
import { createDefaultRoomTiles } from '../../shared/domain/farmyard-geometry'
import { setWorkersAtHome } from '../../shared/domain/player'
import type { GameSession } from '../game/authoritative-session'
import { playMinor } from './_helpers/card-regression-session'
import { createWorkSession } from './_helpers/session-fixtures'

const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

type Print = {
  id: string
  cost: Partial<Resource>
  vp: number
  passing?: boolean
  prepare?: (state: GameState) => void
}

const occupations = (state: GameState) => {
  state.players[0]!.occupationPlayed = ['A087_Conservator', 'A088_HedgeKeeper']
}
const fields = (state: GameState) => {
  state.players[0]!.fields = [
    { row: 0, col: 1, stacks: [{ kind: 'grain', remaining: 3 }] },
    { row: 0, col: 2, stacks: [{ kind: 'vegetable', remaining: 2 }] },
  ]
}

const prints: Print[] = [
  {
    id: 'CFL010_StuckCart', cost: { food: 2 }, vp: 0, passing: true,
    prepare: state => {
      const player = state.players[0]!
      setWorkersAtHome(state, player, 1)
      recordRoundPlacement(player, 'forest', '1')
    },
  },
  { id: 'CFL011_Towhead', cost: { food: 1 }, vp: 0 },
  {
    id: 'CWM061_BackDoor', cost: {}, vp: 0, passing: true,
    prepare: state => {
      state.round = 8
      const player = state.players[0]!
      player.rooms = 3
      player.roomTiles = createDefaultRoomTiles(3)
    },
  },
  { id: 'CWM070_ClockworkMan', cost: { stone: 1 }, vp: 1 },
  { id: 'CWM071_Cookies', cost: {}, vp: 0, prepare: occupations },
  { id: 'CWM072_Crib', cost: { wood: 2 }, vp: 0 },
  {
    id: 'CWM074_Donkey', cost: {}, vp: 1,
    prepare: state => {
      state.players[0]!.pastures = [{ id: 'pen', tiles: [{ row: 0, col: 1 }], animalType: null, animalCount: 0 }]
    },
  },
  { id: 'CWM083_FreeRangeChickens', cost: { wood: 1, food: 1 }, vp: 0, prepare: fields },
  { id: 'CWM085_Fruitcake', cost: { grain: 1 }, vp: 1, prepare: occupations },
  { id: 'CWM088_GrainElevator', cost: { wood: 2 }, vp: 0 },
  {
    id: 'CWM094_LampOil', cost: {}, vp: 1,
    prepare: state => {
      const player = state.players[0]!
      player.resources.sheep = 2
      player.pastures = [{ id: 'pen', tiles: [{ row: 0, col: 1 }], animalType: 'sheep', animalCount: 2 }]
    },
  },
  { id: 'CWM100_PlumPatch', cost: {}, vp: 2, prepare: fields },
  { id: 'CWM103_Raspberries', cost: {}, vp: 1, prepare: occupations },
  { id: 'CWM113_WildBreeding', cost: {}, vp: 0, passing: true },
  { id: 'CWM114_WineCloset', cost: { wood: 1, clay: 2 }, vp: 0 },
]

function play({ id, cost, prepare }: Print) {
  const session = createWorkSession({
    options: { playerCount: 2 },
    configure: state => {
      state.round = 4
      const player = state.players[0]!
      player.minorHand = [id]
      player.resources = { ...emptyResources, ...cost }
      prepare?.(state)
    },
  })
  sessions.push(session)
  return playMinor(session, id)
}

describe('Classic improvement costs and printed points', () => {
  it.each(prints)('$id charges the printed cost and scores the printed points', card => {
    const response = play(card)
    expect(response.ok, response.error).toBe(true)
    const player = response.state.players[0]!
    expect(player.minorHand).not.toContain(card.id)
    for (const resource of Object.keys(card.cost) as (keyof Resource)[]) {
      expect(player.resources[resource]).toBe(0)
    }
    const entries = response.scores?.[0]?.categories.find(category => category.key === 'cards')?.entries
    if (card.passing) {
      expect(response.state.players[1]!.minorHand).toContain(card.id)
      expect(player.minorPlayed).not.toContain(card.id)
      expect(getCardDefinitionById(card.id)?.vp).toBe(0)
    } else {
      expect(player.minorPlayed).toContain(card.id)
      expect(entries).toContainEqual(expect.objectContaining({ cardId: card.id, score: card.vp }))
    }
  })

  const shortPayments = prints.flatMap(card => Object.entries(card.cost).map(([resource, count]) => ({
    ...card, resource, cost: { ...card.cost, [resource]: count - 1 },
  })))
  it.each(shortPayments)('$id stays in hand when one $resource is missing', card => {
    const response = play(card)
    const player = response.state.players[0]!
    expect(player.minorHand).toContain(card.id)
    expect(player.minorPlayed).not.toContain(card.id)
    expect(player.resources).toMatchObject(card.cost)
  })

  it.each(prints.filter(card => card.prepare && !Object.keys(card.cost).length))(
    '$id still requires its printed prerequisite even though it costs no resources', card => {
      const response = play({ ...card, prepare: undefined })
      expect(response.state.players[0]!.minorHand).toContain(card.id)
    },
  )
})
