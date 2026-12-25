import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { positionKey } from '../../domain/farm'
import { getLogicalFields } from '../helpers/card-field'
import { getPermittedExtraSowableFields } from '../../domain/farmyard-interaction'

const CARD_ID = 'H115_Fieldsman'

const cardImpl = {
  effect: {
    id: CARD_ID,
    modifySowAmount: ({ player, target, selections, actionContext }) => {
      if (target.kind === 'extra' && !target.isField) return
      const keys = new Map<string, string>()
      for (const field of getLogicalFields(player)) {
        if (field.kind === 'farmyard') keys.set(positionKey(field), field.id)
        else for (const slot of field.slots) keys.set(positionKey(slot.tile), field.id)
      }
      for (const extra of getPermittedExtraSowableFields(player, actionContext)) {
        const key = positionKey(extra.tile)
        if (extra.isField && !keys.has(key)) keys.set(key, extra.groupKey ?? key)
      }
      const count = new Set(selections.map(sel => keys.get(positionKey(sel))).filter(Boolean)).size
      if (count === 1 || count === 2) return { delta: 3 - count }
    },
  },
} satisfies CardImpl

export const H115_Fieldsman = defineOccupationCard({
  meta: {
    id: "H115_Fieldsman",
    name: "Fieldsman",
    deck: "H",
    number: 115,
    category: "CROP_PROVIDER",
    desc: ["Each time you sow in exactly 1 or 2 <FIELD>, place 2 or 1 additional Goods of the respective type in each newly planted <FIELD>, respectively."],
    cost: {},
    players: "1+",
    implemented: true,
  },
  impl: cardImpl,
})

export const H115_Fieldsman_impl = H115_Fieldsman.impl
