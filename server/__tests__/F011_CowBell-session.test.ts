import { afterEach, expect, it } from 'vitest'
import type { FarmTilePosition, InteractionAnimalReorgZone } from '../../shared/contract/types'
import { getAssignedAnimalsByType } from '../../shared/domain/animals'
import { countUnusedFarmyardSpaces } from '../../shared/domain/farmyard-usage'
import type { SessionResponse } from '../game/authoritative-session'
import { restoreSession } from './_helpers/card-play-lifecycle'
import { cardSession, disposeCardSessions, field, nextTurn, ok, settle, stock } from './_helpers/single-card-session'
import { commit, option, turn } from './_helpers/whole-round'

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

const bellZones = (response: SessionResponse) => zonesOf(response).filter(zone => zone.cardId === id)

it.each([[1, [2]], [2, [2, 2]], [3, [2, 1, 1]], [4, [1, 1, 1, 1]], [6, [1, 1, 1, 1]]])('with %i unused spaces it holds %j cattle, which leave the spaces unused', (unused, spread) => {
  const capacity = spread.reduce((sum, count) => sum + count, 0)
  const session = herd(unused, 'cattle', capacity + 1)
  const reorg = ok(session.takeAction(0, 'cattle-market'))
  const bells = bellZones(reorg)
  const house = zonesOf(reorg).find(zone => zone.zoneType === 'house')!
  expect(bells).toHaveLength(unused)
  for (const bell of bells) expect(bell).toMatchObject({ allowedAnimalType: 'cattle', countsFarmyardSpaceAsUnused: true })
  const kept = bells.slice(0, spread.length).map((bell, index) => fill(bell, 'cattle', spread[index]!))
  const over = [fill(bells[0]!, 'cattle', bells[0]!.capacity + 1), ...kept.slice(1)]
  expect(session.resolveChoice(0, 'confirm', { zones: over }).ok).toBe(false)
  if (unused > spread.length) expect(session.resolveChoice(0, 'confirm', { zones: bells.slice(0, spread.length + 1).map(bell => fill(bell, 'cattle', 1)) }).ok).toBe(false)
  const placed = ok(session.resolveChoice(0, 'confirm', { zones: [fill(house, 'cattle', 1), ...kept] }))
  const player = placed.state.players[0]!
  expect(getAssignedAnimalsByType(player, placed.state).cattle).toBe(capacity + 1)
  expect(countUnusedFarmyardSpaces(player)).toBe(unused)
  expect(placed.scores[0]!.categories.find(category => category.key === 'empty')?.quantity).toBe(unused)
  const restored = restoreSession(session)
  expect(getAssignedAnimalsByType(restored.state.players[0]!, restored.state).cattle).toBe(capacity + 1)
  restored.dispose()
})

it.each([[2, 2], [3, 3], [6, 4]])('with %i unused spaces its cattle count as %i spaces for Cow Prince', (unused, spaces) => {
  const session = herd(unused, 'cattle', 4)
  session.state.players[0]!.occupationPlayed = ['C134_CowPrince']
  session.loadState(session.state)
  const bells = bellZones(ok(session.takeAction(0, 'cattle-market')))
  let left = 4
  const zones = bells.slice(0, 4).map(bell => {
    const count = Math.min(bell.capacity, left)
    left -= count
    return fill(bell, 'cattle', count)
  })
  const kept = ok(session.resolveChoice(0, 'confirm', { zones }))
  expect(kept.scores[0]!.categories.find(category => category.key === 'cardBonusVp')?.total).toBe(spaces)
})

it('keeps all cattle when a returned field adds an unused space', () => {
  const session = cardSession({ round: 12 }, (player, state) => {
    player.pastures = []
    player.minorPlayed = [id]
    player.minorHand = ['F005_AbandonedWillow']
    player.fields = tiles.filter(tile => !player.roomTiles.some(room => room.row === tile.row && room.col === tile.col))
      .slice(2).map(tile => field(tile.row, tile.col))
    stock(state, 'cattle-market', { cattle: 5 })
  })
  expect(getAssignedAnimalsByType(turn(session, 0, 'cattle-market').state.players[0]!, session.state).cattle).toBe(5)
  turn(session, 1, 'forest')
  const response = turn(session, 0, 'meeting-place', option('actions.improvement.name'), commit({ positions: ['2-4'] }))
  expect(countUnusedFarmyardSpaces(response.state.players[0]!)).toBe(3)
  expect(getAssignedAnimalsByType(response.state.players[0]!, response.state).cattle).toBe(5)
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
