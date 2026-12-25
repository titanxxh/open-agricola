import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { hasInactiveWorkerInSupply } from '../../domain/player'
import { getLogicalFields } from '../helpers/card-field'
import { getActionNewlyUsedTiles } from '../helpers/farmyard-events'
import { reservedWorkerTurn } from '../helpers/reserved-worker-turn'

const CARD_ID = 'G093_Naturalist'

const worker = reservedWorkerTurn(CARD_ID, { food: 1 })

const cardImpl = {
  effect: worker.effect,
  listeners: [{
    id: CARD_ID, cardIds: [CARD_ID], actions: ['plow'], phases: ['after'],
    handler: ctx => {
      const p = ctx.player
      if (!hasInactiveWorkerInSupply(p) || !p.resources.food || !getActionNewlyUsedTiles(ctx).length) return
      const count = getLogicalFields(p).length
      if (count >= 5 && count <= 8) return { sourceCard: CARD_ID, flow: worker.offer() }
    },
  }],
} satisfies CardImpl

export const G093_Naturalist = defineOccupationCard({
  meta: {
    id: "G093_Naturalist",
    name: "Naturalist",
    deck: "G",
    number: 93,
    category: "ACTIONS_BOOSTER",
    desc: ["Each time you plow your 5th, 6th, 7th, and 8th <FIELD>, you can pay 1 <FOOD> to place a Person from your supply later that Round."],
    cost: {},
    players: "1+",
    implemented: true,
  },
  impl: cardImpl,
})

export const G093_Naturalist_impl = G093_Naturalist.impl
