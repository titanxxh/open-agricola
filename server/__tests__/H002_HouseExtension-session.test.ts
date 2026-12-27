import { describe, expect, it } from 'vitest'
import type { Field, PlayerState } from '../../shared/contract/types'
import { mixedSession } from './_helpers/classic-mixed-session'
import { goodsOf, offers, ok, playMinor, waiting } from './_helpers/single-card-session'

const id = 'H002_HouseExtension'
const field = (row: number, col: number, grain: number): Field => ({ row, col, stacks: grain > 0 ? [{ kind: 'grain', remaining: grain }] : [] })
const start = (houseType: PlayerState['houseType'], fields: Field[]) => mixedSession(5, (_, p) => {
  p.minorHand = [id]
  p.houseType = houseType
  Object.assign(p.resources, { stone: 1, grain: 0, wood: 0, clay: 0, reed: 0 })
  p.fields = fields
})

describe('H002 House Extension', () => {
  it('exchanges a field next to the stone house for a free stone room and loses its grain', () => {
    const session = start('stone', [field(0, 0, 1), field(1, 1, 3), field(1, 2, 2)])
    let r = ok(playMinor(session, id))
    expect(waiting(r).request).toMatchObject({ selection: { selectablePositions: [{ row: 0, col: 0 }, { row: 1, col: 1 }] } })
    expect(goodsOf(r).stone).toBe(0)
    expect(session.commitSelectionChoice(0, { positions: [{ row: 1, col: 2 }] }).ok).toBe(false)
    expect(session.commitSelectionChoice(0, { positions: [{ row: 0, col: 0 }, { row: 1, col: 1 }] }).ok).toBe(false)

    r = ok(session.commitSelectionChoice(0, { positions: [{ row: 1, col: 1 }] }))

    const player = r.state.players[0]!
    expect(r.interaction.stateId === 'wait' && r.interaction.request.kind).not.toBe('farm-select')
    expect(player.roomTiles).toContainEqual({ row: 1, col: 1 })
    expect(player.rooms).toBe(3)
    expect(player.houseType).toBe('stone')
    expect(player.fields.map(({ row, col }) => [row, col])).toEqual([[0, 0], [1, 2]])
    expect(goodsOf(r)).toMatchObject({ grain: 0, stone: 0, clay: 0, reed: 0 })
    expect(r.state.players[1]!.minorHand).toContain(id)
  })

  it('builds the room on an empty field next to the house', () => {
    const session = start('stone', [field(2, 1, 0)])
    ok(playMinor(session, id))
    const r = ok(session.commitSelectionChoice(0, { positions: [{ row: 2, col: 1 }] }))
    expect(r.state.players[0]!.roomTiles).toContainEqual({ row: 2, col: 1 })
    expect(r.state.players[0]!.fields).toEqual([])
  })

  it.each<[string, PlayerState['houseType'], Field[]]>([
    ['a clay house', 'clay', [field(1, 1, 3)]],
    ['a wooden house', 'wood', [field(1, 1, 3)]],
    ['no field next to the house', 'stone', [field(1, 2, 3), field(0, 4, 1)]],
    ['no field', 'stone', []],
  ])('cannot be played with %s', (_, houseType, fields) => {
    const session = start(houseType, fields)
    const r = session.takeAction(0, 'major-improvement')
    expect(offers(r).some(offer => offer.value === id)).toBe(false)
    expect(r.state.players[0]!.minorHand).toContain(id)
    expect(r.state.players[0]!.rooms).toBe(2)
  })
})
