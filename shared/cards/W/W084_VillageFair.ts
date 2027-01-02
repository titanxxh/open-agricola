import { defineMinorCard } from '../card-source'
import { getExchangesInWindow } from '../../actions/effects/exchange'
import type { ActionFlow } from '../../contract/types'
import { collectCardDefinitionsAs } from '../helpers/card-type'
import { canUseGuestThisRound, grantGuestLeaf } from '../helpers/guest-flow'
import { bonusVpLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'W084_VillageFair'
const REWARDS = [
  { animal: 'sheep', guests: 1, points: 3 },
  { animal: 'boar', guests: 2, points: 2 },
  { animal: 'cattle', guests: 3, points: 1 },
] as const

const cardImpl = {
  prerequisiteCheck: player => collectCardDefinitionsAs(player, 'major').some(card => card.isCookery),
  effect: {
    id: CARD_ID,
    onBuy: (state, player, _payment, context) => {
      const children: ActionFlow[] = []
      for (const trade of getExchangesInWindow(player, 'anytime', state, context?.actionHooks)) {
        const reward = REWARDS.find(({ animal }) => trade.from[animal] === 1)
        if (!reward || Object.keys(trade.from).length !== 1 || !trade.to.food) continue
        const guests = canUseGuestThisRound(state) ? reward.guests : 0
        children.push({
          type: 'seq',
          children: [
            { type: 'leaf', actionId: 'exchange', sourceCard: CARD_ID, actionContext: { directTrade: trade } },
            bonusVpLeaf(CARD_ID, reward.points),
            ...Array.from({ length: guests }, () => grantGuestLeaf(CARD_ID)),
          ],
        })
      }
      if (!children.length) return
      return children.length === 1 ? { ...children[0]!, optional: true } : { type: 'xor', optional: true, children }
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W084_VillageFair = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Village Fair",
    deck: "W",
    number: 84,
    category: "ACTIONS_BOOSTER",
    desc: ["When you play this card, you can immediately turn exactly 1 <SHEEP>/<PIG>/<CATTLE> into <FOOD>. If you do, you get 1/2/3 Guest tokens and 3/2/1 <SCORE>."],
    cost: { cider: 3 },
    extraVp: true,
    prerequisite: "Cooking Major Improvement",
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W084_VillageFair_impl = W084_VillageFair.impl
