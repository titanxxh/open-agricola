import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { getLogicalFields, mutateLogicalFields } from '../helpers/card-field'

const CARD_ID = 'F008_WateringCan'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (state, player) => {
      const mutations = mutateLogicalFields(state, player, { sourceCard: CARD_ID })
      for (const field of getLogicalFields(player)) {
        for (const crop of ['grain', 'vegetable'] as const) {
          const top = field.slots.find(slot => slot.stack?.kind === crop)
          if (top) mutations.grow({ fieldId: field.id, slot: top.index }, 1)
          else {
            const lower = field.slots.find(slot => slot.layers.some(layer => layer.kind === crop))
            if (lower) mutations.insertBottom({ fieldId: field.id, slot: lower.index }, crop, 1)
          }
        }
      }
    },
  },
} satisfies CardImpl

export const F008_WateringCan = defineMinorCard({
  meta: {
    id: "F008_WateringCan",
    name: "Watering Can",
    deck: "F",
    number: 8,
    category: "CROP_PROVIDER",
    desc: ["Immediately add 1 <GRAIN>/<VEGETABLE> from the general supply to each of your <FIELD> containing <GRAIN>/<VEGETABLE>."],
    cost: { food: 1 },
    passing: true,
    implemented: true,
  },
  impl: cardImpl,
})

export const F008_WateringCan_impl = F008_WateringCan.impl
