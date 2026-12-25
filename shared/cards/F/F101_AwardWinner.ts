import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { readCardExtraData } from '../helpers/card-state'
import { sumActualPaidResource } from '../helpers/event-provenance'
import { bonusVpLeaf, payGainActionFlow } from '../helpers/pay-gain-node'

const CARD_ID = 'F101_AwardWinner'

const cardImpl = {
  listeners: [{
    id: CARD_ID + '-buy', cardIds: [CARD_ID], actions: ['pay'], phases: ['after'],
    handler: ctx => {
      if (readCardExtraData(ctx.player, CARD_ID, 'round') === ctx.state.round) return
      const materials = (['wood', 'clay', 'stone', 'reed'] as const).filter(key => ctx.player.resources[key] &&
        sumActualPaidResource(ctx.ownActionEvents ?? ctx.actionEvents, key, e =>
          e.paymentFor === 'major-improvement' || e.paymentFor === 'minor-improvement'))
      const choices = materials.map(key => payGainActionFlow({
        cardId: CARD_ID, cost: { [key]: 1 }, choiceLabelKey: 'resources.' + key,
        followUp: [bonusVpLeaf(CARD_ID), { type: 'leaf', sourceCard: CARD_ID, actionId: 'special-effect',
          params: { kind: 'set-extra-data', key: 'round', value: ctx.state.round } }],
      }))
      if (!choices.length) return
      return { sourceCard: CARD_ID, flow: choices.length === 1 ? { ...choices[0]!, optional: true } : { type: 'xor', optional: true, children: choices } }
    },
  }],
} satisfies CardImpl

export const F101_AwardWinner = defineOccupationCard({
  meta: {
    id: "F101_AwardWinner",
    name: "Award Winner",
    deck: "F",
    number: 101,
    category: "POINTS_PROVIDER",
    desc: ["Once per Round, when you build a Major or Minor Improvement, you can buy 1 <SCORE> by paying 1 additional Building Resource of those paid."],
    cost: {},
    extraVp: true,
    players: "1+",
    implemented: true,
  },
  impl: cardImpl,
})

export const F101_AwardWinner_impl = F101_AwardWinner.impl
