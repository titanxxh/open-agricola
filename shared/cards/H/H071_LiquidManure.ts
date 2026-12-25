import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { animalKeysForState } from '../../contract/animals'

const CARD_ID = 'H071_LiquidManure'

const cardImpl = {
  prerequisiteCheck: (p, s) => animalKeysForState(s).reduce((n, key) => n + (p.resources[key] ?? 0), 0) >= 4,
  effect: {
    id: CARD_ID,
    modifySowAmount: ({ target }) => target.kind === 'extra' && !target.isField ? undefined : { delta: 1 },
  },
} satisfies CardImpl

export const H071_LiquidManure = defineMinorCard({
  meta: {
    id: "H071_LiquidManure",
    name: "Liquid Manure",
    deck: "H",
    number: 71,
    category: "CROP_PROVIDER",
    desc: ["Each time you sow, place 1 additional Good of the respective type in each newly planted <FIELD>."],
    cost: {},
    prerequisite: "4 Animals",
    implemented: true,
  },
  impl: cardImpl,
})

export const H071_LiquidManure_impl = H071_LiquidManure.impl
