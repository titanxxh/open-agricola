import { describe, expect, it } from 'vitest'
import type { GameEvent } from '../../../contract/events'
import type { PlayerState } from '../../../contract/types'
import { createInitialState } from '../../../session/state-bootstrap'
import { listReturnableEmptyFieldTiles, returnEmptyFieldTile } from '../field-removal'
import { listReturnableBuiltRoomTiles, returnBuiltRoomTile } from '../room-removal'

const setup = (configure: (player: PlayerState) => void) => {
  const state = createInitialState(42, { playerCount: 2 })
  const player = state.players[0]!
  configure(player)
  const events: Array<Record<string, unknown>> = []
  const eventSink = { emit: (event: Record<string, unknown>) => { events.push(event) } } as never
  return { state, player, events, eventSink }
}

const removedEvents = (events: Array<Record<string, unknown>>) =>
  events.filter((event) => event.type === 'farm.tilesRemoved') as Array<Extract<GameEvent, { type: 'farm.tilesRemoved' }>>

describe('field removal helper', () => {
  it('returns only an empty farmyard field and reports the freed tile', () => {
    const { player, events, eventSink } = setup((p) => {
      p.fields = [{ row: 0, col: 2, stacks: [] }, { row: 0, col: 3, stacks: [{ kind: 'grain', remaining: 2 }] }]
    })
    expect(listReturnableEmptyFieldTiles(player)).toEqual([{ row: 0, col: 2 }])
    expect(returnEmptyFieldTile(player, { row: 0, col: 3 }, 'CARD', eventSink)).toBeNull()
    expect(player.fields).toHaveLength(2)

    const receipt = returnEmptyFieldTile(player, { row: 0, col: 2 }, 'CARD', eventSink)
    expect(receipt).toMatchObject({ kind: 'remove-fields', sourceCardId: 'CARD', positions: [{ row: 0, col: 2 }] })
    expect(player.fields).toEqual([{ row: 0, col: 3, stacks: [{ kind: 'grain', remaining: 2 }] }])
    expect(removedEvents(events)).toEqual([expect.objectContaining({
      sourceCardId: 'CARD', removedTiles: [{ playerId: player.id, row: 0, col: 2, kind: 'field' }],
    })])
  })
})

describe('room removal helper', () => {
  it('never offers a starting room or a room whose loss splits the home', () => {
    const { player } = setup((p) => {
      p.roomTiles = [{ row: 2, col: 0 }, { row: 1, col: 0 }, { row: 0, col: 0 }, { row: 0, col: 1 }]
      p.rooms = 4
    })
    // (0,0) joins (0,1) to the starting rooms; only the far end can go.
    expect(listReturnableBuiltRoomTiles(player)).toEqual([{ row: 0, col: 1 }])
  })

  it('offers nothing in a two-room starting home', () => {
    const { player } = setup(() => {})
    expect(player.roomTiles).toHaveLength(2)
    expect(listReturnableBuiltRoomTiles(player)).toEqual([])
  })

  it('updates the room count and moves a pet from the returned room into the rest of the home', () => {
    const { state, player, events, eventSink } = setup((p) => {
      p.roomTiles = [{ row: 2, col: 0 }, { row: 1, col: 0 }, { row: 0, col: 0 }]
      p.rooms = 3
      p.resources.sheep = 1
      p.houseAnimals = { '0-0': 'sheep' }
    })
    const receipt = returnBuiltRoomTile(state, player, { row: 0, col: 0 }, 'CARD', eventSink)
    expect(receipt).toMatchObject({ kind: 'remove-rooms', positions: [{ row: 0, col: 0 }] })
    expect(player.rooms).toBe(2)
    expect(player.roomTiles).toEqual([{ row: 2, col: 0 }, { row: 1, col: 0 }])
    expect(Object.values(player.houseAnimals)).toEqual(['sheep'])
    expect(Object.keys(player.houseAnimals)[0]).not.toBe('0-0')
    expect(removedEvents(events)).toEqual([expect.objectContaining({
      removedTiles: [{ playerId: player.id, row: 0, col: 0, kind: 'room' }],
    })])
    expect(returnBuiltRoomTile(state, player, { row: 1, col: 0 }, 'CARD', eventSink)).toBeNull()
  })
})
