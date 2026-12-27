import { afterEach, expect, it } from 'vitest'
import type { FieldCrop } from '../../shared/contract/field-crops'
import type { FarmyardSpaceState, PlayerState } from '../../shared/contract/types'
import { readCardExtraData } from '../../shared/cards/helpers/card-state'
import { cardSession, disposeCardSessions, endRound, field, goodsOf, playMinor, settle, storedOn } from './_helpers/single-card-session'

const NO_TILL = 'M111_NoTillFarming'
const PERMACULTURIST = 'CWM040_Permaculturist'
const FORESTER = 'H116_Forester'
afterEach(disposeCardSessions)

const crop = (spaceKey: string, kind: FieldCrop, remaining: number, sourceCardId = PERMACULTURIST): FarmyardSpaceState =>
  ({ spaceKey, sourceCardId, kind: 'non-field-crop-space', crop: { kind, remaining } })

const start = (round: number, configure: (player: PlayerState) => void) => cardSession({ round }, (player, state) => {
  for (const seat of state.players) seat.resources.food = 20
  player.pastures = []
  player.occupationPlayed = [PERMACULTURIST]
  configure(player)
})
const harvest = (configure: (player: PlayerState) => void) => {
  const session = start(4, configure)
  const asked: string[] = []
  const response = endRound(session, ({ playerIndex, sourceCard, request }) => {
    if (sourceCard) asked.push(sourceCard)
    return request.options?.length ? session.resolveChoice(playerIndex, request.options.find(option => option.value !== '__skip__')!.value) : undefined
  })
  return { response, asked }
}

it('takes one crop from fields, spaces and cards in the same field phase', () => {
  const { response } = harvest(player => {
    player.occupationPlayed = [PERMACULTURIST, FORESTER]
    player.fields = [field(0, 1, 'grain', 3)]
    player.farmyardSpaceStates = [crop('0-3', 'grain', 2), crop('0-4', 'vegetable', 1, NO_TILL)]
    player.cardStates[FORESTER] = { extraData: { stacks: [3, 1] } }
  })
  expect(goodsOf(response)).toMatchObject({ grain: 2, vegetable: 1, wood: 2 })
  const player = response.state.players[0]!
  expect(player.farmyardSpaceStates).toEqual([crop('0-3', 'grain', 1)])
  expect(readCardExtraData(player, FORESTER, 'stacks')).toEqual([2])
  expect(response.state.events.flatMap(event => event.type === 'resource.moved' && event.reason === 'reap' ? [event.resources] : []))
    .toHaveLength(5)
})

it('lets Grain Market use grain that only came from non-field spaces', () => {
  const { response, asked } = harvest(player => {
    player.minorPlayed = ['F069_GrainMarket']
    player.farmyardSpaceStates = [crop('0-3', 'grain', 2)]
  })
  expect(asked).toEqual(['F069_GrainMarket'])
  expect(goodsOf(response)).toMatchObject({ grain: 0, vegetable: 1 })
})

it('gives Agricultural Labourer clay once for each harvested grain', () => {
  const { response } = harvest(player => {
    player.occupationPlayed = [PERMACULTURIST, 'C120_AgriculturalLabourer']
    player.cardStates.C120_AgriculturalLabourer = { counters: { clay: 8 } }
    player.fields = [field(0, 1, 'grain', 2)]
    player.farmyardSpaceStates = [crop('0-3', 'grain', 2)]
  })
  expect(goodsOf(response)).toMatchObject({ grain: 2, clay: 2 })
  expect(storedOn(response, 'C120_AgriculturalLabourer', 'clay')).toBe(6)
})

it.each([[2, 1, 2], [0, 0, 3]])('lets Hayloft Barn release food once for %i grain spaces', (spaces, food, left) => {
  const { response } = harvest(player => {
    player.minorPlayed = ['B021_HayloftBarn']
    player.cardStates.B021_HayloftBarn = { extraData: { foodCount: 3 } }
    player.farmyardSpaceStates = [crop('0-2', 'vegetable', 2), ...['0-3', '0-4'].slice(0, spaces).map(key => crop(key, 'grain', 2))]
  })
  expect(goodsOf(response)).toMatchObject({ grain: spaces, food: 16 + food })
  expect(readCardExtraData(response.state.players[0]!, 'B021_HayloftBarn', 'foodCount')).toBe(left)
})

it.each([
  [4, [3, 1], 5, 3], [3, [3], 4, 0], [8, [], 8, 0],
])('Shaving Horse with %i wood and stacks %j on Forester', (wood, stacks, left, food) => {
  const { response } = harvest(player => {
    player.occupationPlayed = [FORESTER]
    player.minorPlayed = ['A048_ShavingHorse']
    player.resources.wood = wood
    player.cardStates[FORESTER] = { extraData: { stacks } }
  })
  expect(goodsOf(response)).toMatchObject({ wood: left, food: 16 + food })
})

it('harvests non-field spaces in an extra field phase', () => {
  const session = start(5, player => {
    player.minorHand = ['E025_BumperCrop']
    player.fields = [field(0, 1, 'grain', 2), field(0, 2, 'grain', 2)]
    player.farmyardSpaceStates = [crop('0-3', 'grain', 2)]
  })
  const response = settle(session, playMinor(session, 'E025_BumperCrop'))
  expect(goodsOf(response).grain).toBe(3)
  expect(response.state.players[0]!.farmyardSpaceStates).toEqual([crop('0-3', 'grain', 1)])
})

it('does not treat an emptied non-field space as an emptied field', () => {
  const { response, asked } = harvest(player => {
    player.occupationPlayed = [PERMACULTURIST, 'D113_FoodMerchant', 'G141_CropRotator']
    player.minorPlayed = ['F054_EdibleRoots']
    player.resources.vegetable = 1
    player.fields = [field(0, 1)]
    player.farmyardSpaceStates = [crop('0-3', 'grain', 1), crop('0-4', 'vegetable', 1, NO_TILL)]
  })
  expect(asked.filter(card => card !== 'D113_FoodMerchant')).toEqual([])
  expect(goodsOf(response)).toMatchObject({ grain: 1, food: 16 })
  expect(response.state.players[0]!.fields[0]!.stacks).toEqual([])
})

it.each(['F071_ArtistsGarden', 'G141_CropRotator'])('is left alone by the single-field harvest of %s', card => {
  const occupation = card.startsWith('G')
  const session = start(5, player => {
    if (occupation) player.occupationPlayed.push(card)
    else player.minorPlayed = [card]
    player.fields = [field(0, 1, 'grain', 2)]
    player.farmyardSpaceStates = [crop('0-3', 'grain', 2)]
  })
  const response = endRound(session, ({ playerIndex, request }) => request.options?.length
    ? session.resolveChoice(playerIndex, request.options.find(option => option.value !== '__skip__')!.value) : undefined)
  expect(response.state.players[0]!.farmyardSpaceStates).toEqual([crop('0-3', 'grain', 2)])
})
