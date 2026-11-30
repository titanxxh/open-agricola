import { describe, expect, it } from 'vitest'
import { withActiveRegistry } from '../../../cards/active-registry'
import { createOfficialCardRegistry } from '../../../cards/__tests__/card-environment'
import { returnCardToBoard } from '../../../cards/helpers/return-card'
import { D060_LargePottery } from '../../../cards/D/D060_LargePottery'
import { M068_Church } from '../../../cards/M/M068_Church'
import type { ActionExecutionContext, ActionSpace, GameState, PlayerState, Resource } from '../../../contract/types'
import type { DraftGameEvent } from '../../../contract/events'
import { specialEffectAction } from '../special-effect'
import { passMinorCardToLeftAction } from '../internal/pass-minor-card-to-left'

const PAWNBROKER = 'CWM039_Pawnbroker'

const makePlayer = (): PlayerState => ({
  id: 'p1', name: 'P1', color: 'red',
  resources: { wood: 0, clay: 0, reed: 0, stone: 0, food: 0, grain: 0, vegetable: 0, sheep: 0, boar: 0, cattle: 0, begging: 0 } as Resource,
  rooms: 2, houseType: 'wood', fields: [], fences: 0, roomTiles: [], stableTiles: [],
  improvements: [], minorHand: [], minorPlayed: [], occupationHand: [], occupationPlayed: [],
  houseAnimals: {}, stableAnimals: {}, pastures: [], fenceSegments: [],
  majorEffects: { wellRounds: 0 }, startPlayer: false, activeModifiers: [], cardStates: {},
}) as PlayerState

const makeState = (player: PlayerState): GameState =>
  ({ players: [player], availableMajorImprovements: [] }) as unknown as GameState

const pledge = (player: PlayerState, cardId: string) => {
  const events: DraftGameEvent[] = []
  const ctx: ActionExecutionContext = {
    state: makeState(player), player, space: { id: 'special-effect' } as ActionSpace, sourceCard: PAWNBROKER,
    params: { kind: 'pledge-improvement', cardId },
    eventSink: { emit: event => { events.push(event) }, emitMany: next => { events.push(...next) } },
  }
  const result = withActiveRegistry(createOfficialCardRegistry(), () => specialEffectAction.execute(ctx))
  return { result, events }
}

describe('pledge-improvement special effect', () => {
  it('records the pledge on the improvement and emits card.pledged', () => {
    const player = makePlayer()
    player.improvements = ['Major_Well']
    const { result, events } = pledge(player, 'Major_Well')
    expect(result.type).toBe('ok')
    expect(player.cardStates.Major_Well).toEqual({ pledge: { sourceCardId: PAWNBROKER } })
    expect(events).toEqual([expect.objectContaining({ type: 'card.pledged', playerId: 'p1', cardId: 'Major_Well', sourceCardId: PAWNBROKER })])
  })

  it.each([
    ['an improvement not in front of the player', (player: PlayerState) => { player.improvements = [] }],
    ['an improvement without printed points', (player: PlayerState) => { player.minorPlayed = ['A076_Cob'] }],
    ['a card that passes itself on from play', (player: PlayerState) => { player.minorPlayed = ['M102_SavingsDeposit'] }],
    ['an improvement already pledged', (player: PlayerState) => {
      player.improvements = ['Major_Well']
      player.cardStates.Major_Well = { pledge: { sourceCardId: PAWNBROKER } }
    }],
  ])('fails without changing state for %s', (_name, prepare) => {
    const player = makePlayer()
    prepare(player)
    const target = player.minorPlayed[0] ?? 'Major_Well'
    const before = structuredClone(player)
    const { result, events } = pledge(player, target)
    expect(result.type).toBe('fail')
    expect(player).toEqual(before)
    expect(events).toEqual([])
  })
})

describe('a Pledged Improvement cannot leave play', () => {
  const pledged = (cardId: string) => {
    const player = makePlayer()
    player.improvements = [cardId]
    player.cardStates[cardId] = { pledge: { sourceCardId: PAWNBROKER } }
    return player
  }

  it('returnCardToBoard throws', () => {
    const player = pledged('Major_Fireplace1')
    expect(() => returnCardToBoard(player, 'Major_Fireplace1', makeState(player))).toThrow(/cannot leave play/)
    expect(player.improvements).toEqual(['Major_Fireplace1'])
  })

  it('swap-improvement-with-board throws', () => {
    const player = pledged('Major_Joinery')
    const state = { players: [player], availableMajorImprovements: ['Major_Pottery'] } as unknown as GameState
    expect(() => withActiveRegistry(createOfficialCardRegistry(), () => specialEffectAction.execute({
      state, player, space: { id: 'special-effect' } as ActionSpace, sourceCard: 'D027_Retraining',
      params: { kind: 'swap-improvement-with-board', from: 'Major_Joinery', to: 'Major_Pottery' },
    }))).toThrow(/cannot leave play/)
    expect(player.improvements).toEqual(['Major_Joinery'])
  })

  it('pass-minor-card-to-left throws', () => {
    const player = makePlayer()
    player.minorPlayed = ['M102_SavingsDeposit']
    player.cardStates.M102_SavingsDeposit = { pledge: { sourceCardId: PAWNBROKER } }
    const state = { players: [player, { ...makePlayer(), id: 'p2' }] } as unknown as GameState
    expect(() => withActiveRegistry(createOfficialCardRegistry(), () => passMinorCardToLeftAction.execute({
      state, player, space: { id: 'pass-minor-card-to-left' } as ActionSpace, sourceCard: 'M102_SavingsDeposit',
      params: { cardId: 'M102_SavingsDeposit' },
    }))).toThrow(/cannot leave play/)
    expect(player.minorPlayed).toEqual(['M102_SavingsDeposit'])
  })

  it('M068_Church cannot be played on a pledged Village Church, and its removal asserts', () => {
    const player = pledged('Major_Moor_VillageChurch')
    expect(M068_Church.impl.prerequisiteCheck!(player)).toBe(false)
    expect(() => M068_Church.impl.effect!.onBuy!(makeState(player), player)).toThrow(/cannot leave play/)
    expect(M068_Church.impl.prerequisiteCheck!({ ...player, cardStates: {} })).toBe(true)
  })

  it('D060_LargePottery cannot be played on a pledged Pottery', () => {
    const player = pledged('Major_Pottery')
    expect(D060_LargePottery.impl.prerequisiteCheck!(player)).toBe(false)
    expect(D060_LargePottery.impl.prerequisiteCheck!({ ...player, cardStates: {} })).toBe(true)
  })
})
