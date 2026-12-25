import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { plowAction } from '../../actions/effects/plow'

const CARD_ID = 'G149_BoarLord'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onStartHarvest: (state, player, ctx) => {
      if (!player.resources.boar || state.players.some(p => p.id !== player.id && p.resources.boar >= player.resources.boar)) return
      if (!plowAction.canBeExecutedByPlayer(state, player, { actionHooks: ctx?.actionHooks })) return
      return { type: 'leaf', actionId: 'plow', optional: true, sourceCard: CARD_ID, actionContext: { trueAction: false } }
    },
  },
} satisfies CardImpl

export const G149_BoarLord = defineOccupationCard({
  meta: {
    id: "G149_BoarLord",
    name: "Boar Lord",
    deck: "G",
    number: 149,
    category: "FARM_PLANNER",
    desc: ["At the start of each Harvest, if you alone have the most <PIG>, you can plow 1 <FIELD>."],
    cost: {},
    players: "4+",
    implemented: true,
  },
  impl: cardImpl,
})

export const G149_BoarLord_impl = G149_BoarLord.impl
