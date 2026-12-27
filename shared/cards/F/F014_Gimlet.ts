import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { constructUnitDiscountTrade, constructedRoomMaterial } from '../helpers/construct-cost'
import { getActionStableConstructions } from '../helpers/construction-events'
import { readCardExtraData } from '../helpers/card-state'

const CARD_ID = 'F014_Gimlet'

const cardImpl = {
  listeners: [{
    id: CARD_ID + '-room', cardIds: [CARD_ID], actions: ['construct'], phases: ['computeCosts'],
    handler: ctx => {
      const material = constructedRoomMaterial(ctx)
      if (!material) return
      return { trades: [constructUnitDiscountTrade(CARD_ID, { [material]: 1 })] }
    },
  }, {
    id: CARD_ID + '-stable', cardIds: [CARD_ID], actions: ['stables'], phases: ['computeCosts'],
    handler: ({ state, player, params }) => {
      if (readCardExtraData(player, CARD_ID, 'round') === state.round) return
      if (state.events.some(event => event.type === 'farm.stableBuilt' && event.round === state.round
        && event.stables.some(s => s.playerId === player.id))) return
      const count = Math.min(2, Number(params?.stableCount ?? 0))
      const unit = params?.stableUnitCost as { wood?: number } | undefined
      if (!count || !unit?.wood) return
      return { trades: [{
        from: {}, to: { wood: 1 }, scope: 'unit', max: 1, groupId: CARD_ID,
        groupMin: count, groupMax: count, sourceId: CARD_ID,
      }] }
    },
  }, {
    id: CARD_ID + '-used', cardIds: [CARD_ID], actions: ['stables'], phases: ['immediatelyAfter'], mandatory: true,
    handler: ctx => {
      if (!getActionStableConstructions(ctx, ctx.player.id).length) return
      return { sourceCard: CARD_ID, flow: {
        type: 'leaf', sourceCard: CARD_ID, actionId: 'special-effect',
        params: { kind: 'set-extra-data', key: 'round', value: ctx.state.round },
      } }
    },
  }],
} satisfies CardImpl

export const F014_Gimlet = defineMinorCard({
  meta: {
    id: "F014_Gimlet",
    name: "Gimlet",
    deck: "F",
    number: 14,
    category: "FARM_PLANNER",
    desc: ["You pay 1 less <WOOD>/<CLAY>/<STONE> for each <WOOD>/<CLAY>/<STONE> Room. Once per Round, when you build <STABLE>, you pay 1 less <WOOD> each for up to 2 <STABLE>."],
    cost: { wood: 1, clay: 1 },
    vp: 1,
    implemented: true,
  },
  impl: cardImpl,
})

export const F014_Gimlet_impl = F014_Gimlet.impl
