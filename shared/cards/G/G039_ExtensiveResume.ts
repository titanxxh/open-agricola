import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { countOccupations } from '../helpers/prerequisites'

const CARD_ID = 'G039_ExtensiveResume'

const cardImpl = {
  effect: {
    id: CARD_ID,
    computeBonusScore: (_state, player) => {
      const occupations = countOccupations(player)
      if (occupations >= 7) return 3
      if (occupations === 6) return 2
      if (occupations === 5) return 1
      return 0
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G039_ExtensiveResume = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Extensive Resume",
    deck: "G",
    number: 39,
    category: "POINTS_PROVIDER",
    desc: ["During scoring, you get 1/2/3 <SCORE> for having played 5/6/7 Occupations."],
    cost: {},
    extraVp: true,
    prerequisite: "No Occupations",
    occupationPrerequisites: { max: 0 },
  },
  impl: cardImpl,
})

export const G039_ExtensiveResume_impl = G039_ExtensiveResume.impl
