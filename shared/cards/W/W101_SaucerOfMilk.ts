import { defineMinorCard } from '../card-source'
import type { ActionFlow } from '../../contract/types'
import { ENTERED_PLAY_ROUND_KEY, readCardExtraData } from '../helpers/card-state'
import { playerHasCardCapability } from '../helpers/card-type'
import { payGainActionFlow } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'W101_SaucerOfMilk'
const COST = { food: 2 }

const pass: ActionFlow = {
  type: 'leaf', actionId: 'pass-minor-card-to-left', sourceCard: CARD_ID, params: { cardId: CARD_ID, intoPlay: true },
}

const payOrPass: ActionFlow = {
  type: 'xor',
  anytimeWindow: { allowed: true },
  requiresExplicitChoice: true,
  children: [payGainActionFlow({ cardId: CARD_ID, cost: COST, gain: { score: 1 } }), pass],
}

const cardImpl = {
  prerequisiteCheck: player => playerHasCardCapability(player, 'cookingHearthIdentity') || playerHasCardCapability(player, 'ovenIdentity'),
  effect: {
    id: CARD_ID,
    onEndHarvest: (state, player) =>
      readCardExtraData<number>(player, CARD_ID, ENTERED_PLAY_ROUND_KEY) === state.round ? undefined : payOrPass,
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W101_SaucerOfMilk = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Saucer of Milk",
    deck: "W",
    number: 101,
    category: "POINTS_PROVIDER",
    desc: ["At the end of each Harvest, you must pay 2 <FOOD> to get 1 <SCORE> or pass this card to the player on your left, who must place it in front of them."],
    cost: {},
    extraVp: true,
    prerequisite: "Cooking Hearth or any Oven",
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W101_SaucerOfMilk_impl = W101_SaucerOfMilk.impl
