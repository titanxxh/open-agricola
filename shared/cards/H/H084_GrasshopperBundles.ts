import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { harvestRounds } from '../../contract/state-constants'
import { getLogicalFields } from '../helpers/card-field'
import { canBreedAnimals, breedLeaf } from '../../actions/effects/breed'

const CARD_ID = 'H084_GrasshopperBundles'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onRoundEnd: (s, p) => {
      if (harvestRounds.includes(s.round)) return
      const grain = getLogicalFields(p).reduce((n, field) =>
        n + field.stacks.reduce((sum, stack) => sum + (stack.kind === 'grain' ? stack.remaining : 0), 0), 0)
      const animal = grain >= 8 ? 'cattle' : grain >= 4 ? 'boar' : 'sheep'
      if (canBreedAnimals(s, p, { sourceCard: CARD_ID, animalTypes: [animal] })) return breedLeaf(CARD_ID, [animal])
    },
  },
} satisfies CardImpl

export const H084_GrasshopperBundles = defineMinorCard({
  meta: {
    id: "H084_GrasshopperBundles",
    name: "Grasshopper Bundles",
    deck: "H",
    number: 84,
    category: "LIVESTOCK_PROVIDER",
    desc: ["Your <SHEEP>/<PIG>/<CATTLE> breed at the end of each Round without a Harvest if you have 0-3/4-7/8+ <GRAIN> in your <FIELD> at that time."],
    cost: {},
    prerequisite: "2 Pastures",
    implemented: true,
  },
  impl: cardImpl,
})

export const H084_GrasshopperBundles_impl = H084_GrasshopperBundles.impl
