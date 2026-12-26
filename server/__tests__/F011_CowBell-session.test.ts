import { afterEach, expect, it } from 'vitest'
import type { FarmTilePosition, InteractionAnimalReorgZone } from '../../shared/contract/types'
import { getAssignedAnimalsByType } from '../../shared/domain/animals'
import { countUnusedFarmyardSpaces } from '../../shared/domain/farmyard-usage'
import type { SessionResponse } from '../game/authoritative-session'
import { restoreSession } from './_helpers/card-play-lifecycle'
import { cardSession, disposeCardSessions, field, nextTurn, ok, settle, stock } from './_helpers/single-card-session'

const id = 'F011_CowBell'
afterEach(disposeCardSessions)

const tiles: FarmTilePosition[] = [0, 1, 2].flatMap(row => [0, 1, 2, 3, 4].map(col => ({ row, col })))
const herd = (unused: number, animal: 'cattle' | 'sheep', count: number) => cardSession({ round: 12 }, (player, state) => {
  player.pastures = []
  player.minorPlayed = [id]
  player.fields = tiles.filter(tile => !player.roomTiles.some(room => room.row === tile.row && room.col === tile.col))
    .slice(unused).map(tile => field(tile.row, tile.col))
  stock(state, animal === 'cattle' ? 'cattle-market' : 'sheep-market', { [animal]: count })
})
const zonesOf = (response: SessionResponse): InteractionAnimalReorgZone[] => {
  if (response.interaction.stateId !== 'wait' || response.interaction.request.kind !== 'animal-reorg') return []
  return response.interaction.request.zones
}
const fill = (zone: InteractionAnimalReorgZone, animal: 'cattle' | 'sheep', count: number): InteractionAnimalReorgZone =>
  ({ ...zone, animalType: animal, animalCount: count, animalCounts: { [animal]: count } })

it.each([[1, 2], [2, 4], [6, 4]])('with %i unused spaces it holds %i cattle, which leave the spaces unused', (unused, capacity) => {
  const session = herd(unused, 'cattle', capacity + 1)
  const reorg = ok(session.takeAction(0, 'cattle-market'))
  const bell = zonesOf(reorg).find(zone => zone.cardId === id)!
  const house = zonesOf(reorg).find(zone => zone.zoneType === 'house')!
  expect(bell).toMatchObject({ capacity, allowedAnimalType: 'cattle', countsFarmyardSpaceAsUnused: true })
  expect(session.resolveChoice(0, 'confirm', { zones: [fill(bell, 'cattle', capacity + 1)] }).ok).toBe(false)
  const kept = ok(session.resolveChoice(0, 'confirm', { zones: [fill(house, 'cattle', 1), fill(bell, 'cattle', capacity)] }))
  const player = kept.state.players[0]!
  expect(getAssignedAnimalsByType(player, kept.state).cattle).toBe(capacity + 1)
  expect(countUnusedFarmyardSpaces(player)).toBe(unused)
  expect(kept.scores[0]!.categories.find(category => category.key === 'empty')?.quantity).toBe(unused)
  const restored = restoreSession(session)
  expect(getAssignedAnimalsByType(restored.state.players[0]!, restored.state).cattle).toBe(capacity + 1)
  restored.dispose()
})

it('holds no sheep', () => {
  const session = herd(6, 'sheep', 3)
  const reorg = ok(session.takeAction(0, 'sheep-market'))
  const bell = zonesOf(reorg).find(zone => zone.cardId === id)!
  expect(session.resolveChoice(0, 'confirm', { zones: [fill(bell, 'sheep', 2)] }).ok).toBe(false)
  expect(getAssignedAnimalsByType(settle(session, reorg).state.players[0]!, session.state).sheep).toBe(1)
})

it('offers no room without an unused space', () => {
  const session = herd(0, 'cattle', 3)
  const reorg = ok(session.takeAction(0, 'cattle-market'))
  expect(zonesOf(reorg).some(zone => zone.cardId === id)).toBe(false)
  expect(getAssignedAnimalsByType(settle(session, reorg).state.players[0]!, session.state).cattle).toBe(1)
})

it('loses room when the last unused space is plowed', () => {
  const session = herd(1, 'cattle', 3)
  let response = settle(session, ok(session.takeAction(0, 'cattle-market')))
  expect(getAssignedAnimalsByType(response.state.players[0]!, response.state).cattle).toBe(3)
  response = nextTurn(session, response, 'forest')
  response = nextTurn(session, response, 'farmland')
  if (response.interaction.stateId === 'wait' && response.interaction.request.kind === 'farm-select')
    response = ok(session.commitSelectionChoice(0, { tile: { row: 0, col: 0 } }))
  expect(countUnusedFarmyardSpaces(response.state.players[0]!)).toBe(0)
  const settled = settle(session, response)
  expect(getAssignedAnimalsByType(settled.state.players[0]!, settled.state).cattle).toBe(1)
})
