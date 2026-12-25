import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { hasActionSpaceAcquisition } from '../helpers/event-provenance'
import { gainLeaf } from '../helpers/pay-gain-node'
import { animalKeysForState } from '../../contract/animals'

const CARD_ID = 'G040_HeavyCart'

const cardImpl = {
  prerequisiteCheck: (player, state) => animalKeysForState(state).reduce((n, animal) => n + (player.resources[animal] ?? 0), 0) >= 2,
  listeners: [{
    id: CARD_ID + '-extra', cardIds: [CARD_ID], actions: ['collect', 'gain'], phases: ['after'], mandatory: true,
    handler: ctx => {
      const options = (['wood', 'clay', 'reed', 'stone'] as const)
        .filter(key => hasActionSpaceAcquisition(ctx, [key]))
        .map(key => gainLeaf(CARD_ID, { [key]: 1 }))
      if (!options.length) return
      return { sourceCard: CARD_ID, flow: options.length === 1 ? options[0]! : { type: 'xor', children: options } }
    },
  }],
} satisfies CardImpl

export const G040_HeavyCart = defineMinorCard({
  meta: {
    id: "G040_HeavyCart",
    name: "Heavy Cart",
    deck: "G",
    number: 40,
    category: "GOODS_PROVIDER",
    desc: ["Each time you take Building Resources from an action space, you get 1 additional Resource of a type that you just took."],
    cost: { wood: 2 },
    prerequisite: "2 Animals",
    implemented: true,
  },
  impl: cardImpl,
})

export const G040_HeavyCart_impl = G040_HeavyCart.impl
