import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { hasInactiveWorkerInSupply } from '../../domain/player'
import { isUsedThisTurnOrGap, markUsedThisTurnOrGapLeaf } from '../helpers/turn-token'
import { payGainFlow } from '../helpers/pay-gain-node'

const CARD_ID = 'H127_MotherOfTwins'

const cardImpl = {
  listeners: [{
    id: CARD_ID + '-twin', cardIds: [CARD_ID], actions: ['family-growth'], phases: ['after'], requiresTrueAction: true,
    handler: ({ player }) => {
      if (player.resources.food < 4 || !hasInactiveWorkerInSupply(player) || isUsedThisTurnOrGap(player, CARD_ID)) return
      return { sourceCard: CARD_ID, flow: payGainFlow({
        cardId: CARD_ID, cost: { food: 4 }, followUp: [
          markUsedThisTurnOrGapLeaf(player, CARD_ID),
          { type: 'leaf', sourceCard: CARD_ID, actionId: 'family-growth', actionContext: { trueAction: false, skipRoomCheck: true } },
        ],
      }) }
    },
  }],
} satisfies CardImpl

export const H127_MotherOfTwins = defineOccupationCard({
  meta: {
    id: "H127_MotherOfTwins",
    name: "Mother of Twins",
    deck: "H",
    number: 127,
    category: "FARM_PLANNER",
    desc: ["Once per Turn, when you take a __Family Growth__ action, you can pay 4 <FOOD> to get an additional Newborn, which does not require room in your House."],
    cost: {},
    players: "3+",
    implemented: true,
  },
  impl: cardImpl,
})

export const H127_MotherOfTwins_impl = H127_MotherOfTwins.impl
