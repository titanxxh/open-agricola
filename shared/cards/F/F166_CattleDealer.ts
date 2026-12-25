import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { getActionFarmOperations } from '../helpers/farmyard-events'
import { positionKey } from '../../domain/farm'
import { payGainFlow } from '../helpers/pay-gain-node'

const CARD_ID = 'F166_CattleDealer'

const cardImpl = {
  listeners: [{
    id: CARD_ID, cardIds: [CARD_ID], actions: ['fence'], phases: ['after'],
    handler: ctx => {
      let count = 0
      for (const op of getActionFarmOperations(ctx) ?? []) {
        if (op.kind !== 'fence' || op.playerId !== ctx.player.id) continue
        const old = new Set(op.before.pastures.flatMap(p => p.tiles ?? []).map(positionKey))
        count += op.after.pastures.filter(p => p.tiles && p.tiles.length >= 3 && p.tiles.every(t => !old.has(positionKey(t)))).length
      }
      const uses = Math.min(count, ctx.player.resources.reed)
      if (!uses) return
      const children = Array.from({ length: uses }, () => payGainFlow({ cardId: CARD_ID, cost: { reed: 1 }, gain: { cattle: 2 } }))
      return { sourceCard: CARD_ID, flow: children.length === 1 ? children[0]! : { type: 'seq', children } }
    },
  }],
} satisfies CardImpl

export const F166_CattleDealer = defineOccupationCard({
  meta: {
    id: "F166_CattleDealer",
    name: "Cattle Dealer",
    deck: "F",
    number: 166,
    category: "LIVESTOCK_PROVIDER",
    desc: ["Each time you <FENCE> a new Pasture covering at least 3 Farmyard spaces, you can pay 1 <REED> to get 2 <CATTLE>."],
    cost: {},
    players: "4+",
    implemented: true,
  },
  impl: cardImpl,
})

export const F166_CattleDealer_impl = F166_CattleDealer.impl
