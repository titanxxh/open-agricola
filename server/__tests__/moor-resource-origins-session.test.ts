import { describe, expect, it, onTestFinished } from 'vitest'
import type { FutureMeepleResourceMap, GameState, PlayerState } from '../../shared/contract/types'
import type { GameSession } from '../game/authoritative-session'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { createWorkSession } from './_helpers/session-fixtures'
import { playMinor, playOccupation } from './_helpers/card-regression-session'
import { resolveNonSkipChoice, resolveSkipChoice } from './_helpers/trigger-select'

const malt = 'M109_Malthouse'
const store = 'M126_CooperativeStore'
const quarry = 'M123_StoneQuarry'
const crusader = 'B106_MoralCrusader'
const seller = 'D159_ReedSeller'
const tile = { row: 0, col: 1 }

const setup = (configure: (player: PlayerState, state: GameState) => void, playerCount = 2) => {
  const session = createWorkSession({
    options: { playerCount, enableFarmersOfTheMoor: true },
    configure(state) {
      state.round = 2
      for (const player of state.players) {
        Object.assign(player.resources, { food: 5, wood: 0, clay: 0, reed: 0, stone: 0, grain: 0, vegetable: 0 })
        player.farmTerrain = []
      }
      configure(state.players[0]!, state)
    },
  })
  onTestFinished(() => session.dispose())
  return session
}

const special = (session: GameSession, action: 'hiring-fair' | 'cut-peat') => {
  const card = session.state.farmersOfTheMoor!.specialActionCards.find(c => c.actions.includes(action))!
  const result = session.takeSpecialAction(0, card.id, action, action === 'cut-peat' ? { tile } : {})
  expect(result.ok, result.error).toBe(true)
  return result
}

const nextRound = (session: GameSession) => {
  const upcoming = session.state.round + 1
  const pending = session.getState().interaction
  if (pending.stateId === 'wait' && pending.request.kind === 'confirm-next-player') {
    expect(session.resolveChoice(pending.playerIndex, 'confirm').ok).toBe(true)
  }
  for (const player of session.state.players) markAllWorkersUsed(session.state, player)
  session.loadState(session.state)
  let response = session.performRoundEnd()
  const interaction = response.interaction
  if (interaction.stateId === 'wait' && interaction.request.kind === 'select-trigger') {
    expect(interaction.request.options.map(option => option.labelKey)).toEqual([
      'actions.exchange.name', 'ui.interactionSelectTriggerPass',
    ])
    response = resolveSkipChoice(session, response)
  }
  expect(response.ok, response.error).toBe(true)
  expect(response.state.round).toBe(upcoming)
  return response.state
}

const conversions = (state: GameState, card: string) => state.events.filter(event =>
  event.type === 'resource.exchanged' && event.exchangeSource === card,
)

describe('Card conversions and their statistics', () => {
  it.each([false, true])('Malthouse records a single conversion only when accepted (%s)', accept => {
    const session = setup(player => {
      player.minorPlayed = [malt]
      player.resources.grain = 1
      player.farmTerrain = [{ ...tile, kind: 'moor' }]
    })
    const offer = special(session, 'cut-peat')
    const done = accept ? resolveNonSkipChoice(session, offer) : resolveSkipChoice(session, offer)
    expect(done.ok, done.error).toBe(true)
    const player = done.state.players[0]!
    expect(player.resources).toMatchObject({ food: accept ? 9 : 5, grain: accept ? 0 : 1 })
    expect(conversions(done.state, malt)).toHaveLength(accept ? 1 : 0)
    if (accept) expect(conversions(done.state, malt)[0]).toMatchObject({ paid: { grain: 1 }, gained: { food: 4 } })
    expect(player.stats.resourcesConverted.grain ?? 0).toBe(accept ? 1 : 0)
    expect(player.stats.foodFromConversion.grain ?? 0).toBe(accept ? 4 : 0)
  })

  it('Cooperative Store counts the resource paid once and spends one usage counter', () => {
    const session = setup(player => {
      player.minorPlayed = [store]
      player.cardStates[store] = { counters: { usage: 1 } }
      player.resources.clay = 1
    })
    const action = 'M126-cooperative-store-anytime'
    const result = resolveNonSkipChoice(session, session.takeAnytimeAction(0, action))
    expect(result.ok, result.error).toBe(true)
    const player = result.state.players[0]!
    expect(player.resources).toMatchObject({ clay: 0, wood: 1 })
    expect(player.cardStates[store]?.counters?.usage).toBe(0)
    expect(conversions(result.state, store)).toMatchObject([{ paid: { clay: 1 }, gained: { wood: 1 } }])
    expect(player.stats.resourcesConverted.clay).toBe(1)
    expect(player.stats.foodFromConversion.clay ?? 0).toBe(0)
    expect(session.takeAnytimeAction(0, action).ok).toBe(false)
  })

  it.each([
    { playerCount: 2, buy: false }, { playerCount: 2, buy: true },
    { playerCount: 4, buy: false }, { playerCount: 4, buy: true },
  ])('Reed Seller tracks the buyer’s seventh material for Claypipe ($playerCount players, buyer $buy)', ({ buy, playerCount }) => {
    const session = setup((player, state) => {
      state.round = 5
      player.occupationPlayed = [seller]
      player.resources.reed = 1
      const buyer = state.players[1]!
      buyer.minorPlayed = ['A053_Claypipe']
      buyer.cardStates.A053_Claypipe = { extraData: { workPhaseTally: { round: 5, amounts: { [buyer.id]: 6 } } } }
    }, playerCount)
    let result = session.takeAnytimeAction(0, 'D159-reed-seller-anytime')
    for (let step = 0; step < 16; step++) {
      const prompt = result.interaction
      if (prompt.stateId !== 'wait') break
      if (prompt.request.kind === 'confirm-player-switch') {
        result = session.resolveChoice(prompt.request.fromPlayerIndex, 'confirm')
      } else if (prompt.request.kind === 'choice') {
        result = session.resolveChoice(prompt.playerIndex, buy && prompt.playerIndex === 1 ? 'buy' : 'decline')
      } else break
      expect(result.ok, result.error).toBe(true)
    }
    const owner = result.state.players[0]!
    expect(owner.resources).toMatchObject({ reed: 0, food: buy ? 7 : 8 })
    expect(result.state.players[1]!.resources).toMatchObject({ reed: buy ? 1 : 0, food: buy ? 3 : 5 })
    expect(conversions(result.state, seller)).toHaveLength(buy ? 0 : 1)
    expect(owner.stats.resourcesConverted.reed ?? 0).toBe(buy ? 0 : 1)
    expect(owner.stats.foodFromConversion.reed ?? 0).toBe(buy ? 0 : 3)
    expect(owner.cardStates[seller]?.extraData?.sale).toBeUndefined()
    const buyer = result.state.players[1]!
    expect(buyer.cardStates.A053_Claypipe?.extraData?.workPhaseTally).toMatchObject({ round: 5, amounts: { [buyer.id]: buy ? 7 : 6 } })
    const after = nextRound(session)
    expect(after.players[1]!.resources.food).toBe(5)
    expect(after.events.filter(e => e.type === 'resource.moved' && e.sourceCardId === 'A053_Claypipe')).toHaveLength(buy ? 1 : 0)
  })
})

describe('Stone Quarry stores and releases physical stone', () => {
  it.each([2, 3])('takes one stone from the printed stock (%i players)', count => {
    const session = setup(player => { player.minorHand = [quarry] }, count)
    const purchase = playMinor(session, quarry)
    expect(purchase.ok, purchase.error).toBe(true)
    const stock = count === 3 ? 3 : 5
    expect(purchase.state.players[0]!.cardStates[quarry]?.counters?.stone).toBe(stock)
    nextRound(session)
    const result = special(session, 'hiring-fair')
    const owner = result.state.players[0]!
    expect(owner.resources.stone).toBe(1)
    expect(owner.cardStates[quarry]?.counters?.stone).toBe(stock - 1)
    expect(result.state.events.filter(e =>
      e.type === 'resource.moved' && e.resources.stone && e.sourceCardId === quarry,
    )).toMatchObject([{
      from: { kind: 'card', cardId: quarry, playerId: owner.id },
      to: { kind: 'player', playerId: owner.id }, resources: { stone: 1 },
    }])
  })

  it('uses the last stone from a retained counter only once', () => {
    const session = setup(player => {
      player.minorPlayed = [quarry]
      player.cardStates[quarry] = { counters: { usage: 1 } }
    })
    const first = special(session, 'hiring-fair')
    expect(first.state.players[0]!.resources.stone).toBe(1)
    expect(first.state.players[0]!.cardStates[quarry]?.counters?.stone).toBe(0)
    nextRound(session)
    const second = special(session, 'hiring-fair')
    expect(second.state.players[0]!.resources.stone).toBe(1)
  })
})

describe('Moral Crusader reads promised goods only', () => {
  it.each([
    'M044_Swamp', 'M045_TreeNursery', 'M048_ForestSwamp', 'M049_SurveyorsMap',
    'A019_Handplow', 'B018_GrasslandHarrow', 'B020_ChainFloat', 'D091_Plowman',
  ])(
    'ignores the promised tile from %s', card => {
      const session = setup(player => {
        player.occupationPlayed = [crusader]
        player.resources.wood = 4
        if (card === 'B018_GrasslandHarrow') player.occupationPlayed.push('D106_WhiskyDistiller')
        if (card === 'D091_Plowman') player.occupationHand = [card]
        else if (card === 'M048_ForestSwamp') {
          player.improvements = ['Major_Fireplace1', 'Major_Fireplace2']
          player.minorPlayed = [card]
          player.farmTerrain = [{ ...tile, kind: 'moor' }]
        } else player.minorHand = [card]
      }, card === 'M049_SurveyorsMap' ? 3 : 2)
      const result = card === 'M048_ForestSwamp' ? special(session, 'cut-peat')
        : card === 'D091_Plowman' ? playOccupation(session, card)
          : playMinor(session, card)
      expect(result.ok, result.error).toBe(true)
      expect(result.state.futureMeeples.some(e => e.cardId === card)).toBe(true)
      const before = result.state.players[0]!.resources.food
      expect(nextRound(session).players[0]!.resources.food).toBe(before)
    },
  )

  it('rewards actual food promised by Whisky Distiller alongside a non-goods tile', () => {
    const session = setup(player => {
      player.occupationPlayed = [crusader, 'D106_WhiskyDistiller']
      player.minorHand = ['M044_Swamp']
      player.resources.grain = 1
    })
    const promise = session.takeAnytimeAction(0, 'D106-whisky-distiller-anytime')
    expect(promise.ok, promise.error).toBe(true)
    const result = playMinor(session, 'M044_Swamp')
    expect(result.ok, result.error).toBe(true)
    expect(result.state.futureMeeples.map(e => e.resources)).toEqual([{ food: 4 }, { moor: 1 }])
    expect(nextRound(session).players[0]!.resources.food).toBe(6)
  })

  it.each([
    { promised: { stable: 1, begging: 1 }, reward: 0 },
    { promised: { field: 1 }, reward: 0 },
    { promised: { forest: 1, grain: 0 }, reward: 0 },
    { promised: { moor: 1, fuel: 1, horse: 1 }, reward: 1 },
    { promised: { field: 1, wood: 2 }, reward: 1 },
    { promised: { horse: 1 }, reward: 1 },
    { promised: { fuel: 1 }, reward: 1 },
  ] satisfies { promised: FutureMeepleResourceMap; reward: number }[])(
    'rewards $promised at most once, ignoring the opponent’s food', ({ promised, reward }) => {
      const session = setup((player, state) => {
        player.occupationPlayed = [crusader]
        state.futureMeeples = [
          { id: 'own', cardId: 'A019_Handplow', round: 8, playerId: player.id, actionId: null, resources: promised },
          { id: 'other', cardId: 'D106_WhiskyDistiller', round: 10, playerId: state.players[1]!.id, actionId: null, resources: { food: 1 } },
        ]
      })
      expect(nextRound(session).players[0]!.resources.food).toBe(5 + reward)
    },
  )
})
