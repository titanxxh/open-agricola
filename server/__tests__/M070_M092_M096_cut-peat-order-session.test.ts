import { describe, expect, it, onTestFinished } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { positionKey } from '../../shared/domain/farm'
import { getUsedFarmyardTileKeys } from '../../shared/domain/farmyard-usage'
import { assertRejectedUnchanged } from './_helpers/negative-rule-audit'
import { createWorkSession } from './_helpers/session-fixtures'
import { expectWait, orderReactionsManually, resolveNonSkipChoice, resolveSkipChoice } from './_helpers/trigger-select'

const MOOR = { row: 0, col: 2 }
const ARCHAEOLOGY = 'M070_MoorArchaeology'
const ARID = 'M092_AridField'
const FALLOW = 'M096_FallowLand'
const goods = { [ARID]: { fuel: 1, food: 1 }, [FALLOW]: { food: 1 } }
type GoodsCard = keyof typeof goods

function chooseFirst(session: GameSession, response: SessionResponse, remaining: string[]) {
  const { interaction } = expectWait(response)
  expect(interaction.playerIndex).toBe(0)
  const { request } = interaction
  if (request.kind !== 'select-trigger') throw new Error(`Expected a trigger choice, got ${request.kind}`)
  const enabled = request.options.filter(option => !option.disabled).map(option => option.value)
  const canPass = remaining.length === 1 && remaining[0] === ARCHAEOLOGY
  expect(enabled.sort()).toEqual([...remaining, ...(canPass ? ['__pass__'] : [])].sort())
  return session.resolveChoice(0, remaining[0]!)
}

function expectStoredGoods(response: SessionResponse, stored: GoodsCard[]) {
  const tokens = response.state.players[0]!.farmyardSpaceStates?.filter(token => token.kind === 'farmyard-goods-token') ?? []
  expect(tokens).toHaveLength(stored.length)
  for (const sourceCardId of stored) {
    expect(tokens).toContainEqual(expect.objectContaining({
      sourceCardId, spaceKey: positionKey(MOOR), resources: goods[sourceCardId],
    }))
  }
}

describe.each(['default', 'manual'])('Cut Peat with Moor Archaeology (%s reaction order)', mode => {
  function cutPeat(cards: GoodsCard[]) {
    const session = createWorkSession({
      options: { playerCount: 2, enableFarmersOfTheMoor: true },
      configure(state) {
        if (mode === 'manual') orderReactionsManually(state)
        const player = state.players[0]!
        player.houseType = 'clay'
        player.minorPlayed = [ARCHAEOLOGY, ...cards.toSorted()]
        player.farmTerrain = [{ ...MOOR, kind: 'moor' }]
        Object.assign(player.resources, { fuel: 0, food: 0 })
      },
    })
    onTestFinished(() => session.dispose())
    const special = session.state.farmersOfTheMoor!.specialActionCards.find(card => card.actions.includes('cut-peat'))!
    const response = session.takeSpecialAction(0, special.id, 'cut-peat', { tile: MOOR })
    expect(response.state.players[0]!.resources).toMatchObject({ fuel: 3, food: 0 })
    return { session, response }
  }

  it.each<{ before: GoodsCard[], after: GoodsCard[], fuel: number, food: number }>([
    { before: [ARID], after: [], fuel: 4, food: 1 },
    { before: [], after: [ARID], fuel: 3, food: 0 },
    { before: [FALLOW], after: [], fuel: 3, food: 1 },
    { before: [], after: [FALLOW], fuel: 3, food: 0 },
    { before: [ARID, FALLOW], after: [], fuel: 4, food: 2 },
    { before: [FALLOW, ARID], after: [], fuel: 4, food: 2 },
    { before: [ARID], after: [FALLOW], fuel: 4, food: 1 },
    { before: [FALLOW], after: [ARID], fuel: 3, food: 1 },
    { before: [], after: [ARID, FALLOW], fuel: 3, food: 0 },
    { before: [], after: [FALLOW, ARID], fuel: 3, food: 0 },
  ])('claims only goods placed before blocking ($before → M070 → $after)', ({ before, after, fuel, food }) => {
    const { session, response } = cutPeat([...before, ...after])
    const order = [...before, ARCHAEOLOGY, ...after]
    let result = response
    for (const index of before.keys()) result = chooseFirst(session, result, order.slice(index))
    expectStoredGoods(result, before)
    expect(result.state.players[0]!.resources).toMatchObject({ fuel: 3, food: 0 })

    const offer = chooseFirst(session, result, [ARCHAEOLOGY, ...after])
    expect(offer.interaction).toMatchObject({ sourceCard: ARCHAEOLOGY, request: { kind: 'choice' } })
    result = resolveNonSkipChoice(session, offer)
    if (before.length === 2) result = chooseFirst(session, result, before)
    if (after.length === 2) result = chooseFirst(session, result, after)

    expect(expectWait(result).interaction.request.kind).toBe('confirm-next-player')
    const player = result.state.players[0]!
    expect(player.resources).toMatchObject({ fuel, food })
    expect(player.supplyTokensConsumed?.fence).toBe(1)
    expect(getUsedFarmyardTileKeys(player)).toContain(positionKey(MOOR))
    expect(player.farmyardSpaceStates).toContainEqual(expect.objectContaining({
      sourceCardId: ARCHAEOLOGY, spaceKey: positionKey(MOOR), blocksPlacement: true,
    }))
    expectStoredGoods(result, after)
    const placements = result.state.events.filter(event => event.type === 'farm.spacesUsed'
      || (event.type === 'resource.moved' && event.to.kind === 'field'))
    expect(placements.map(event => event.sourceCardId)).toEqual(order)
    const claims = result.state.events.filter(event =>
      event.type === 'resource.moved' && event.to.kind === 'player' && event.sourceCardId)
    expect(claims).toMatchObject(before.map(sourceCardId => ({ sourceCardId, resources: goods[sourceCardId] })))
  })

  it('requires both placements but lets the owner decline the fence without claiming either token', () => {
    const { session, response } = cutPeat([ARID, FALLOW])
    assertRejectedUnchanged(session, () => session.resolveChoice(0, '__pass__'))
    const first = chooseFirst(session, response, [ARID, FALLOW, ARCHAEOLOGY])
    assertRejectedUnchanged(session, () => session.resolveChoice(0, '__pass__'))
    const second = chooseFirst(session, first, [FALLOW, ARCHAEOLOGY])
    const offer = chooseFirst(session, second, [ARCHAEOLOGY])
    const result = resolveSkipChoice(session, offer)
    expect(expectWait(result).interaction.request.kind).toBe('confirm-next-player')
    const player = result.state.players[0]!
    expect(player.supplyTokensConsumed?.fence ?? 0).toBe(0)
    expect(getUsedFarmyardTileKeys(player)).not.toContain(positionKey(MOOR))
    expect(player.resources).toMatchObject({ fuel: 3, food: 0 })
    expectStoredGoods(result, [ARID, FALLOW])
  })
})
