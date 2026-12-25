import { defineMinorCard } from '../card-source'
import { getLogicalFields } from '../helpers/card-field'
import { canBreedAnimals, breedLeaf } from '../../actions/effects/breed'
import type { ActionFlow } from '../../contract/types'

const CARD_ID = 'G025_Runestone'

export const G025_Runestone = defineMinorCard({
  meta: {
    id: "G025_Runestone",
    name: "Runestone",
    deck: "G",
    number: 25,
    category: "ACTIONS_BOOSTER",
    desc: ["At the end of Rounds 10 and 12, you can carry out the Field Phase and Breeding Phase of the Harvest for your Farm only. This does not count as a Harvest."],
    cost: { stone: 2 },
    vp: 1,
    implemented: true,
  },
  impl: {
    effect: {
      id: CARD_ID,
      onRoundEnd: (state, player) => {
        if (![10, 12].includes(state.round)) return
        const children: ActionFlow[] = []
        if (getLogicalFields(player).some(f => f.stacks.length))
          children.push({
            type: 'leaf',
            actionId: 'reap',
            sourceCard: CARD_ID,
            actionContext: { trigger: { phase: 'private-field-phase' } },
          })
        if (children.length || canBreedAnimals(state, player, { sourceCard: CARD_ID }))
          children.push(breedLeaf(CARD_ID))
        if (children.length) return { type: 'seq', optional: true, children }
      },
    },
  },
})
