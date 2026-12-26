import { afterEach, expect, it } from 'vitest'
import type { InteractionAnimalReorgZone } from '../../shared/contract/types'
import { getAssignedAnimalsByType } from '../../shared/domain/animals'
import { countUnusedFarmyardSpaces } from '../../shared/domain/farmyard-usage'
import { cardSession, disposeCardSessions, occupy, ok, settle, stock } from './_helpers/single-card-session'

const id = 'F148_Cowboy'
afterEach(disposeCardSessions)

const market = { 'sheep-market': 'sheep', 'pig-market': 'boar', 'cattle-market': 'cattle' } as const
const session = (spaceId: keyof typeof market, left: number, occupied: boolean, occupations = [id], players = 2) =>
  cardSession({ round: 12, players }, (player, state) => {
    player.pastures = []
    player.occupationPlayed = occupations
    stock(state, spaceId, { [market[spaceId]]: left })
    if (occupied) occupy(state, 1, spaceId)
  })

it.each([
  ['sheep-market', 0, 2], ['pig-market', 0, 2], ['cattle-market', 0, 2], ['sheep-market', 3, 4],
] as const)('gets 1 animal from an occupied %s that holds %i (%i players)', (spaceId, left, players) => {
  const game = session(spaceId, left, true, [id], players)
  const response = settle(game, ok(game.takeAction(0, spaceId)))
  expect(getAssignedAnimalsByType(response.state.players[0]!, response.state)[market[spaceId]]).toBe(1)
  const space = response.state.actionSpaces.find(entry => entry.id === spaceId)!
  expect(space.resources[market[spaceId]]).toBe(left)
  expect(space.takenBy).toHaveLength(2)
})

it('keeps 2 of one kind on exactly 1 unused space, which stays unused', () => {
  const game = session('sheep-market', 3, false)
  const unused = countUnusedFarmyardSpaces(game.state.players[0]!)
  const { interaction } = ok(game.takeAction(0, 'sheep-market'))
  if (interaction.stateId !== 'wait' || interaction.request.kind !== 'animal-reorg') throw new Error('no reorganization')
  const [first, second] = interaction.request.zones.filter(zone => zone.cardId === id)
  const house = interaction.request.zones.find(zone => zone.zoneType === 'house')!
  const fill = (zone: InteractionAnimalReorgZone, count: number) => ({ ...zone, animalType: 'sheep' as const, animalCount: count, animalCounts: { sheep: count } })
  expect(game.resolveChoice(0, 'confirm', { zones: [fill(first!, 3)] }).ok).toBe(false)
  expect(game.resolveChoice(0, 'confirm', { zones: [fill(first!, 2), fill(second!, 1)] }).ok).toBe(false)
  const kept = ok(game.resolveChoice(0, 'confirm', { zones: [fill(first!, 2), fill(house, 1)] }))
  expect(getAssignedAnimalsByType(kept.state.players[0]!, kept.state).sheep).toBe(3)
  expect(countUnusedFarmyardSpaces(kept.state.players[0]!)).toBe(unused)
})

it('opens no occupied market before it is played and no other occupied space after', () => {
  expect(session('sheep-market', 0, true, []).takeAction(0, 'sheep-market').ok).toBe(false)
  const game = session('sheep-market', 0, true)
  occupy(game.state, 1, 'forest')
  game.loadState(game.state)
  expect(game.takeAction(0, 'forest').ok).toBe(false)
})
