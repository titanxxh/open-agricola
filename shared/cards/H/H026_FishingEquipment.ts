import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { getAccumulationCollection } from '../helpers/event-provenance'

const CARD_ID = 'H026_FishingEquipment'

const cardImpl = {
  listeners: [{
    id: CARD_ID, cardIds: [CARD_ID], actions: ['collect'], phases: ['after'],
    handler: ctx => {
      const collection = getAccumulationCollection(ctx)
      const food = collection?.space.id === 'fishing' ? collection.resources.food : undefined
      if (food !== 1 && food !== 2) return
      return { sourceCard: CARD_ID, flow: {
        type: 'leaf', actionId: 'improvement', optional: true, sourceCard: CARD_ID,
        params: { types: [food === 1 ? 'major' : 'minor'] },
      } }
    },
  }],
} satisfies CardImpl

export const H026_FishingEquipment = defineMinorCard({
  meta: {
    id: "H026_FishingEquipment",
    name: "Fishing Equipment",
    deck: "H",
    number: 26,
    category: "ACTIONS_BOOSTER",
    desc: ["Each time after you take exactly 1 or 2 <FOOD> from the __Fishing__ accumulation space, you can also take a __Major Improvement__ or __Minor Improvement__ action, respectively."],
    cost: {},
    implemented: true,
  },
  impl: cardImpl,
})
