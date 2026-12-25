import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { animalKeysForState } from '../../contract/animals'
import { harvestRounds } from '../../contract/state-constants'
import { getLogicalFields } from '../helpers/card-field'

const CARD_ID = 'H073_Manure'

const cardImpl = {
  prerequisiteCheck: (p, s) => animalKeysForState(s).reduce((n, key) => n + (p.resources[key] ?? 0), 0) >= 2,
  effect: {
    id: CARD_ID,
    onRoundEnd: (s, p) => {
      if (harvestRounds.includes(s.round) || !getLogicalFields(p).some(f => f.stacks.length)) return
      return { type: 'leaf', actionId: 'reap', sourceCard: CARD_ID, optional: true,
        actionContext: { trigger: { phase: 'private-field-phase' } } }
    },
  },
} satisfies CardImpl

export const H073_Manure = defineMinorCard({
  meta: {
    id: "H073_Manure",
    name: "Manure",
    deck: "H",
    number: 73,
    category: "CROP_PROVIDER",
    desc: ["You can play the Field Phase of the Harvest even at the end of each Round that does not end with a Harvest."],
    cost: {},
    prerequisite: "2 Animals",
    implemented: true,
  },
  impl: cardImpl,
})

export const H073_Manure_impl = H073_Manure.impl
