import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { sumActionSpaceMovedToTriggerPlayerFromSpace } from '../helpers/event-provenance'
import { getStoredResource } from '../helpers/card-storage'
import { payGainFlow, bonusVpLeaf, payLeaf } from '../helpers/pay-gain-node'
import { TRAVELING_PLAYERS_SPACE_IDS } from '../helpers/action-space-categories'

const CARD_ID = 'G154_SealTrainer'

const take = { type: 'leaf' as const, actionId: 'take-from-card', sourceCard: CARD_ID, params: { food: 1 } }
const cardImpl = {
  listeners: [{
    id: CARD_ID + '-store', cardIds: [CARD_ID], actionSpaces: ['fishing'], phases: ['after'],
    handler: ctx => {
      const food = sumActionSpaceMovedToTriggerPlayerFromSpace(ctx, 'food')
      if (food && ctx.player.resources.food >= food) return { sourceCard: CARD_ID, flow: payGainFlow({
        cardId: CARD_ID, cost: { food }, followUp: [{ type: 'leaf', actionId: 'store-on-card', sourceCard: CARD_ID, params: { food } }],
      }) }
    },
  }, {
    id: CARD_ID + '-score', cardIds: [CARD_ID], actionSpaces: [...TRAVELING_PLAYERS_SPACE_IDS], phases: ['before'],
    handler: ({ player }) => {
      if (getStoredResource(player, CARD_ID, 'food')) return { sourceCard: CARD_ID, flow: {
        type: 'seq', optional: true, children: [take, payLeaf({ cardId: CARD_ID, cost: { food: 1 } }), bonusVpLeaf(CARD_ID, 2)],
      } }
    },
  }, {
    id: CARD_ID + '-withdraw', cardIds: [CARD_ID], actions: ['anytime'], phases: ['anytime'], preScoring: true,
    handler: ({ player }) => {
      if (getStoredResource(player, CARD_ID, 'food')) return { sourceCard: CARD_ID, flow: take }
    },
  }],
} satisfies CardImpl

export const G154_SealTrainer = defineOccupationCard({
  meta: {
    id: "G154_SealTrainer",
    name: "Seal Trainer",
    deck: "G",
    number: 154,
    category: "POINTS_PROVIDER",
    desc: ["Each time you use __Fishing__, you can place the <FOOD> here. You can remove it at any time. Each time you use __Traveling Players__, you can buy 2 <SCORE> for 1 of that <FOOD>."],
    cost: {},
    extraVp: true,
    players: "4+",
    implemented: true,
  },
  presentation: { counters: ['food'] },
  impl: cardImpl,
})

export const G154_SealTrainer_impl = G154_SealTrainer.impl
