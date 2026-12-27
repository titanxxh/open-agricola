import { afterEach, describe, expect, it } from 'vitest'
import type { FarmTilePosition, PlayerState } from '../../shared/contract/types'
import { playOccupation } from './_helpers/card-play-lifecycle'
import { accept, cardSession, disposeCardSessions, offersCard, select, skip, waiting } from './_helpers/single-card-session'

const id = 'G089_BarnMaster'
afterEach(disposeCardSessions)

type Animal = 'sheep' | 'boar' | 'cattle'
const pasture = (player: PlayerState, tiles: FarmTilePosition[], animalType: Animal, animalCount: number) => {
  player.pastures.push({ id: `pasture-${player.pastures.length}`, tiles, animalType, animalCount })
  player.resources[animalType] += animalCount
}
const start = (configure: (player: PlayerState) => void) => cardSession({ round: 4 }, player => {
  player.occupationHand = [id]
  player.pastures = []
  configure(player)
})
const farmSelect = (response: Parameters<typeof waiting>[0]) => {
  const { request } = waiting(response)
  if (request.kind !== 'farm-select') throw new Error(`expected a farm selection, got ${request.kind}`)
  return request.farm
}

describe('G089 Barn Master', () => {
  it('builds one free stable in each pasture that is full when the card is played', () => {
    const session = start(player => {
      pasture(player, [{ row: 0, col: 3 }, { row: 0, col: 4 }], 'sheep', 4)
      pasture(player, [{ row: 2, col: 4 }], 'boar', 2)
      pasture(player, [{ row: 1, col: 3 }, { row: 1, col: 4 }], 'cattle', 1)
    })
    let r = playOccupation(session, id)
    expect(offersCard(r, id)).toBe(true)
    r = accept(session, r)
    expect(farmSelect(r)).toMatchObject({ selectableTiles: [{ row: 0, col: 3 }, { row: 0, col: 4 }], maxSelections: 1 })
    expect(session.commitSelectionChoice(0, { stables: [{ row: 2, col: 4 }] }).ok).toBe(false)
    expect(session.commitSelectionChoice(0, { stables: [{ row: 1, col: 3 }] }).ok).toBe(false)
    expect(session.commitSelectionChoice(0, { stables: [{ row: 0, col: 3 }, { row: 0, col: 4 }] }).ok).toBe(false)

    r = select(session, r, { stables: [{ row: 0, col: 4 }] })
    expect(offersCard(r, id)).toBe(true)
    r = accept(session, r)

    const player = r.state.players[0]!
    expect(player.stableTiles).toEqual([{ row: 0, col: 4 }, { row: 2, col: 4 }])
    expect(player.resources.wood).toBe(0)
    expect(offersCard(r, id)).toBe(false)
  })

  it('builds the stable at once when the full pasture has one free space', () => {
    const session = start(player => pasture(player, [{ row: 2, col: 4 }], 'boar', 2))
    const r = accept(session, playOccupation(session, id))
    expect(r.state.players[0]!.stableTiles).toEqual([{ row: 2, col: 4 }])
    expect(offersCard(r, id)).toBe(false)
  })

  it('stops offering stables once the supply runs out', () => {
    const session = start(player => {
      pasture(player, [{ row: 2, col: 4 }], 'boar', 2)
      pasture(player, [{ row: 2, col: 3 }], 'sheep', 2)
      player.stableTiles = [{ row: 0, col: 1 }, { row: 0, col: 2 }, { row: 1, col: 2 }]
    })
    const r = accept(session, playOccupation(session, id))
    expect(r.state.players[0]!.stableTiles).toHaveLength(4)
    expect(r.state.players[0]!.stableTiles).toContainEqual({ row: 2, col: 4 })
    expect(offersCard(r, id)).toBe(false)
  })

  it('may decline the stable', () => {
    const session = start(player => pasture(player, [{ row: 2, col: 4 }], 'boar', 2))
    const r = skip(session, playOccupation(session, id))
    expect(r.state.players[0]!.occupationPlayed).toContain(id)
    expect(r.state.players[0]!.stableTiles).toEqual([])
  })

  it.each<[string, (player: PlayerState) => void]>([
    ['no pasture is full', player => pasture(player, [{ row: 0, col: 3 }, { row: 0, col: 4 }], 'sheep', 3)],
    ['the full pasture already has a stable on every space', player => {
      pasture(player, [{ row: 2, col: 4 }], 'boar', 4)
      player.stableTiles = [{ row: 2, col: 4 }]
    }],
    ['no stable is left in the supply', player => {
      pasture(player, [{ row: 2, col: 4 }], 'boar', 2)
      player.stableTiles = [{ row: 0, col: 1 }, { row: 0, col: 2 }, { row: 1, col: 2 }, { row: 2, col: 2 }]
    }],
  ])('offers nothing when %s', (_, configure) => {
    const session = start(configure)
    const before = session.state.players[0]!.stableTiles.length
    const r = playOccupation(session, id)
    expect(r.state.players[0]!.occupationPlayed).toContain(id)
    expect(offersCard(r, id)).toBe(false)
    expect(r.state.players[0]!.stableTiles).toHaveLength(before)
  })
})
