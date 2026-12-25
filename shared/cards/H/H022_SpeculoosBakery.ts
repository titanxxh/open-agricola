import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { hasInactiveWorkerInSupply } from '../../domain/player'
import { reservedWorkerTurn } from '../helpers/reserved-worker-turn'

const CARD_ID = 'H022_SpeculoosBakery'

const worker = reservedWorkerTurn(CARD_ID, { grain: 1 })

const cardImpl = {
  effect: worker.effect,
  listeners: [{
    id: CARD_ID, cardIds: [CARD_ID], actionSpaces: ['grain-utilization'], phases: ['before'], beforeAdmission: 'triggerOnly',
    handler: ({ player }) => {
      if (player.resources.grain && hasInactiveWorkerInSupply(player)) return { sourceCard: CARD_ID, flow: worker.offer() }
    },
  }],
} satisfies CardImpl

export const H022_SpeculoosBakery = defineMinorCard({
  meta: {
    id: "H022_SpeculoosBakery",
    name: "Speculoos Bakery",
    deck: "H",
    number: 22,
    category: "ACTIONS_BOOSTER",
    desc: ["Each time you use the __Grain Utilization__ action space, you can also pay 1 <GRAIN>. If you do, you can place a Person from your supply later that Round."],
    cost: { wood: 2, clay: 2 },
    vp: 1,
    implemented: true,
  },
  impl: cardImpl,
})

export const H022_SpeculoosBakery_impl = H022_SpeculoosBakery.impl
