import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { getActionStableConstructions } from '../helpers/construction-events'
import { readCardExtraData } from '../helpers/card-state'
import { canFenceOneNewSpace, ONE_SPACE_FREE_FENCE_POLICY } from '../helpers/one-space-fence'
import { listReturnableStableTiles } from '../helpers/stable-removal'
import { positionKey } from '../../domain/farm'
import { payGainActionFlow } from '../helpers/pay-gain-node'

const CARD_ID = 'H088_FenceOverseer'

const cardImpl = {
  listeners: [{
    id: CARD_ID + '-record', cardIds: [CARD_ID], actions: ['stables'], phases: ['immediatelyAfter'], mandatory: true,
    handler: ctx => {
      const positions = getActionStableConstructions(ctx, ctx.player.id).map(s => positionKey(s))
      if (!positions.length) return
      const prior = readCardExtraData<{ round: number; tiles: string[] }>(ctx.player, CARD_ID, 'built')
      const tiles = [...new Set([...(prior?.round === ctx.state.round ? prior.tiles : []), ...positions])]
      return { sourceCard: CARD_ID, flow: { type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID,
        params: { kind: 'set-extra-data', key: 'built', value: { round: ctx.state.round, tiles } } } }
    },
  }, {
    id: CARD_ID + '-fence', cardIds: [CARD_ID], actions: ['anytime'], phases: ['anytime'],
    handler: ({ state, player }) => {
      if (readCardExtraData(player, CARD_ID, 'used') === state.round || !player.resources.food) return
      const built = readCardExtraData<{ round: number; tiles: string[] }>(player, CARD_ID, 'built')
      const tiles = new Set(built?.round === state.round ? built.tiles : [])
      for (const event of state.events) {
        if (event.round !== state.round || event.type !== 'farm.stableBuilt') continue
        for (const stable of event.stables) if (stable.playerId === player.id) tiles.add(positionKey(stable))
      }
      const allowedNewRegionTiles = listReturnableStableTiles(player).filter(tile => tiles.has(positionKey(tile)) &&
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
