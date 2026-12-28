import { defineOccupationCard } from '../card-source'
import { getRenovation } from '../../actions/effects/renovation'
import { getPlowableTiles } from '../../actions/effects/plow'
import type { ActionFlow } from '../../contract/types'
import type { CardImpl } from '../registry'
import { canStartGrantedAction } from '../helpers/granted-action'

const CARD_ID = 'H090_SelfMadeMan'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (state, player, _payment, context) => {
      if (player.rooms !== 2 || !getRenovation(player)) return
      const renovate: ActionFlow = {
        type: 'leaf',
        actionId: 'renovate-house',
        sourceCard: CARD_ID,
        actionContext: { exactCost: {} },
      }
      if (getPlowableTiles(player).length === 0) return renovate
      return {
        type: 'seq',
        children: [renovate, {
          type: 'leaf',
          actionId: 'plow',
          sourceCard: CARD_ID,
          ...(canStartGrantedAction({ cardId: CARD_ID, actionId: 'plow' }, state, player, context?.actionHooks) ? {} : { optional: true }),
        }],
      }
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H090_SelfMadeMan = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Self-Made Man",
    deck: "H",
    number: 90,
    category: "FARM_PLANNER",
    desc: ["If your House has exactly 2 Rooms, immediately renovate it at no cost and afterward plow 1 <FIELD>."],
    cost: {},
    players: "1+",
  },
  impl: cardImpl,
})

export const H090_SelfMadeMan_impl = H090_SelfMadeMan.impl
