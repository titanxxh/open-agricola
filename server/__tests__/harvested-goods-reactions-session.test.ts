import { afterEach, expect, it } from 'vitest'
import type { FarmyardSpaceState, GameState, PlayerState } from '../../shared/contract/types'
import { readCardExtraData } from '../../shared/cards/helpers/card-state'
import { executeCardListener, getRegisteredCardListeners, type CardListenerContext } from '../../shared/cards/card-listeners'
import { cardSession, disposeCardSessions, endRound, field, goodsOf, playMinor, settle, storedOn } from './_helpers/single-card-session'

const BARN = 'B021_HayloftBarn'
const HORSE = 'A048_ShavingHorse'
const LABOURER = 'C120_AgriculturalLabourer'
const SIEVE = 'D065_GrainSieve'
const RIDGER = 'A059_PotatoRidger'
const PERMACULTURIST = 'CWM040_Permaculturist'
const BUMPER = 'E025_BumperCrop'
afterEach(disposeCardSessions)

const space = (spaceKey: string, kind: 'grain' | 'vegetable'): FarmyardSpaceState =>
  ({ spaceKey, sourceCardId: PERMACULTURIST, kind: 'non-field-crop-space', crop: { kind, remaining: 2 } })
const start = (round: number, configure: (player: PlayerState, state: GameState) => void) => cardSession({ round }, (player, state) => {
  for (const seat of state.players) seat.resources.food = 20
  player.pastures = []
  player.occupationPlayed = [PERMACULTURIST]
  configure(player, state)
})
const woodField = (player: PlayerState) => {
  player.minorPlayed.push('D075_WoodField')
  player.cardStates.D075_WoodField = { extraData: { cardFieldStacks: [{ crop: 'wood', remaining: 3 }] } }
}

const bumper = (configure: (player: PlayerState) => void) => {
  const session = start(5, player => {
    player.minorHand = [BUMPER]
    player.fields = [field(0, 1, 'grain', 2), field(0, 2, 'grain', 2)]
    configure(player)
  })
  return settle(session, playMinor(session, BUMPER))
}

it('releases food from Hayloft Barn once in an extra field phase', () => {
  const response = bumper(player => {
    player.minorPlayed = [BARN]
    player.cardStates[BARN] = { extraData: { foodCount: 3 } }
  })
  expect(goodsOf(response)).toMatchObject({ grain: 2, food: 21 })
  expect(readCardExtraData(response.state.players[0]!, BARN, 'foodCount')).toBe(2)
})

it('gives Agricultural Labourer clay for each grain of an extra field phase', () => {
  const response = bumper(player => {
    player.occupationPlayed = [LABOURER]
    player.cardStates[LABOURER] = { counters: { clay: 8 } }
  })
  expect(goodsOf(response)).toMatchObject({ grain: 2, clay: 2 })
  expect(storedOn(response, LABOURER, 'clay')).toBe(6)
})

it.each([[true, 7, 23], [false, 7, 20]])('Shaving Horse in an extra field phase with Wood Field: %s', (planted, wood, food) => {
  const response = bumper(player => {
    player.minorPlayed = [HORSE]
    player.resources.wood = 7
    if (planted) woodField(player)
  })
  expect(goodsOf(response)).toMatchObject({ wood, food })
})

it('reacts once to each regular harvest', () => {
  const response = endRound(start(4, player => {
    player.occupationPlayed = [LABOURER]
    player.minorPlayed = [BARN, HORSE]
    player.cardStates[LABOURER] = { counters: { clay: 8 } }
    player.cardStates[BARN] = { extraData: { foodCount: 3 } }
    player.resources.wood = 7
    player.fields = [field(0, 1, 'grain', 2), field(0, 2, 'grain', 2)]
    woodField(player)
  }))
  expect(goodsOf(response)).toMatchObject({ grain: 2, clay: 2, wood: 7, food: 20 })
  expect(storedOn(response, LABOURER, 'clay')).toBe(6)
  expect(readCardExtraData(response.state.players[0]!, BARN, 'foodCount')).toBe(2)
})

it.each([
  [BARN, 'harvest', false], [BARN, 'private-field-phase', true],
  [HORSE, 'harvest', false], [HORSE, 'private-field-phase', true],
  [LABOURER, 'harvest', false], [LABOURER, 'private-field-phase', true],
  ['E103_Wolf', 'harvest', false], ['E103_Wolf', 'private-field-phase', true],
])('leaves goods moved earlier in the transaction of %s in phase %s to the harvest hook: reacts %s', (card, phase, reacts) => {
  const session = start(4, player => {
    player.occupationPlayed = [LABOURER, 'E103_Wolf']
    player.minorPlayed = [BARN, HORSE]
    player.cardStates[LABOURER] = { counters: { clay: 8 } }
    player.cardStates[BARN] = { extraData: { foodCount: 3 } }
    player.cardStates.E103_Wolf = { stack: ['clay', 'wood', 'grain'] }
    player.resources.wood = 7
  })
  const player = session.state.players[0]!
  const flow = session.withCtx(() => {
    const listener = getRegisteredCardListeners().find(entry => entry.cardIds?.includes(card) && entry.actions?.includes('reap'))!
    return executeCardListener(listener, {
      actionHooks: session.actionHooks, state: session.state, player, space: session.state.actionSpaces[0]!,
      actionId: 'reap', phase: 'after', extraData: { trigger: { phase } },
      transactionEvents: [{
        type: 'resource.moved', resources: { grain: 1, wood: 1 }, from: { kind: 'supply' }, to: { kind: 'player', playerId: player.id }, reason: 'gain',
      }],
    } as unknown as CardListenerContext)
  })
  expect(Boolean(flow)).toBe(reacts)
})

it('does not react to an opponent harvesting', () => {
  const response = endRound(start(4, (player, state) => {
    player.occupationPlayed = [LABOURER]
    player.minorPlayed = [BARN, SIEVE, RIDGER]
    player.cardStates[LABOURER] = { counters: { clay: 8 } }
    player.cardStates[BARN] = { extraData: { foodCount: 3 } }
    player.resources.vegetable = 5
    state.players[1]!.fields = [field(0, 1, 'grain', 2), field(0, 2, 'grain', 2), field(0, 3, 'vegetable', 2)]
  }))
  expect(goodsOf(response)).toMatchObject({ grain: 0, vegetable: 5, clay: 0, food: 16 })
})

it.each([
  ['one field and one non-field space', [field(0, 1, 'grain', 2)], ['0-3'], 3],
  ['two non-field spaces', [], ['0-3', '0-4'], 3],
  ['one non-field space', [], ['0-3'], 1],
])('Grain Sieve with %s', (_name, fields, spaces, grain) => {
  const response = endRound(start(4, player => {
    player.minorPlayed = [SIEVE]
    player.fields = fields
    player.farmyardSpaceStates = spaces.map(key => space(key, 'grain'))
  }))
  expect(goodsOf(response).grain).toBe(grain)
})

it('Grain Sieve counts both grain that Scythe Worker takes from one field', () => {
  const session = start(4, player => {
    player.occupationPlayed = ['A112_ScytheWorker']
    player.minorPlayed = [SIEVE]
    player.fields = [field(0, 1, 'grain', 3)]
  })
  const response = endRound(session, ({ request }) => request.kind === 'choice'
    ? session.resolveChoice(0, request.options!.find(option => option.value !== '__skip__')!.value)
    : session.commitSelectionChoice(0, { positions: [{ row: 0, col: 1 }] }))
  expect(goodsOf(response).grain).toBe(3)
})

it('Grain Sieve gives nothing in an extra field phase', () => {
  expect(goodsOf(bumper(player => { player.minorPlayed = [SIEVE] })).grain).toBe(2)
})

it.each([['vegetable', 4, 22], ['grain', 4, 16]] as const)('Potato Ridger after harvesting only non-field %s', (kind, vegetable, food) => {
  const response = endRound(start(4, player => {
    player.minorPlayed = [RIDGER]
    player.resources.vegetable = 4
    player.farmyardSpaceStates = [space('0-3', kind)]
  }))
  expect(goodsOf(response)).toMatchObject({ vegetable, food })
})
