import { defineMinorCard } from '../card-source'
import { registerHarvestSupplySubstitution } from '../../actions/helpers/harvest-count-registry'
import type { CardImpl } from '../registry'

const CARD_ID = 'G067_GiantScarecrow'

registerHarvestSupplySubstitution(CARD_ID, ({ player, crop }) => crop === 'grain' && player.minorPlayed.includes(CARD_ID))

const cardImpl = {
  effect: { id: CARD_ID },
} satisfies CardImpl

export const G067_GiantScarecrow = defineMinorCard({
  meta: {
    id: "G067_GiantScarecrow",
    name: "Giant Scarecrow",
    deck: "G",
    number: 67,
    category: "CROP_PROVIDER",
    desc: ["Each time you would harvest <GRAIN> from your <FIELD>, leave it there and take a corresponding number of <GRAIN> from the general supply."],
    cost: { wood: 2 },
    vp: 1,
    prerequisite: "2 Occupations",
    occupationPrerequisites: { min: 2 },
    implemented: true,
  },
  impl: cardImpl,
})

export const G067_GiantScarecrow_impl = G067_GiantScarecrow.impl
