import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import type { PlayerState } from '../../contract/types'
import { getActionStableConstructions } from '../helpers/construction-events'
import { readCardExtraData } from '../helpers/card-state'
import { canFenceOneNewSpace, ONE_SPACE_FREE_FENCE_POLICY } from '../helpers/one-space-fence'
import { keepRoundRecord, readRoundRecord } from '../helpers/round-record'
import { listReturnableStableTiles } from '../helpers/stable-removal'
import { positionKey } from '../../domain/farm'
import { payGainActionFlow } from '../helpers/pay-gain-node'

const CARD_ID = 'H088_FenceOverseer'
const stableKey = (player: PlayerState, tile: { row: number; col: number }) => `${player.id}:${positionKey(tile)}`

const cardImpl = {
  listeners: [{
    id: CARD_ID + '-record', cardIds: [CARD_ID], zones: ['hand', 'played'], actions: ['stables'], phases: ['immediatelyAfter'],
    scope: 'any', mandatory: true,
    handler: ctx => {
      const builder = ctx.triggerPlayer ?? ctx.player
      const stables = getActionStableConstructions(ctx, builder.id).map(tile => stableKey(builder, tile))
      if (!stables.length) return
      return { sourceCard: CARD_ID, countCardUse: false, flow: keepRoundRecord(ctx.state, CARD_ID, ctx.ownerPlayer ?? ctx.player,
        [...readRoundRecord<string[]>(ctx.state, CARD_ID) ?? [], ...stables]) }
    },
  }, {
    id: CARD_ID + '-fence', cardIds: [CARD_ID], actions: ['anytime'], phases: ['anytime'],
    handler: ({ state, player }) => {
      if (readCardExtraData(player, CARD_ID, 'used') === state.round || !player.resources.food) return
      const built = readRoundRecord<string[]>(state, CARD_ID) ?? []
      const allowedNewRegionTiles = listReturnableStableTiles(player).filter(tile => built.includes(stableKey(player, tile)) &&
        !player.pastures.some(p => p.tiles.some(t => positionKey(t) === positionKey(tile))))
      const fencePolicy = { ...ONE_SPACE_FREE_FENCE_POLICY, allowedNewRegionTiles, cancelPolicy: 'forbidCancel' }
      if (!allowedNewRegionTiles.length || !canFenceOneNewSpace(state, player, fencePolicy)) return
      return { sourceCard: CARD_ID, flow: payGainActionFlow({ cardId: CARD_ID, cost: { food: 1 }, followUp: [
        { type: 'leaf', actionId: 'fence', sourceCard: CARD_ID, actionContext: { fencePolicy, trueAction: false } },
        { type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID, params: { kind: 'set-extra-data', key: 'used', value: state.round } },
      ] }) }
    },
  }],
} satisfies CardImpl

export const H088_FenceOverseer = defineOccupationCard({
  meta: {
    id: "H088_FenceOverseer",
    name: "Fence Overseer",
    deck: "H",
    number: 88,
    category: "FARM_PLANNER",
    desc: ["Once per Round, you can pay 1 <FOOD> to <FENCE> a <STABLE> that you built that Round as a 1-space Pasture (according to the <FENCE> building rules) without paying <WOOD> for the <FENCE>."],
    cost: {},
    players: "1+",
    implemented: true,
  },
  impl: cardImpl,
})

export const H088_FenceOverseer_impl = H088_FenceOverseer.impl
