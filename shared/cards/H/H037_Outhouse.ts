import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { countOccupations } from '../helpers/prerequisites'

const CARD_ID = 'H037_Outhouse'

const cardImpl = {
  prerequisiteCheck: (player, state) =>
    (state?.players ?? []).some(other => other.id !== player.id && countOccupations(other) < 2),
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H037_Outhouse = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Outhouse",
    deck: "H",
    number: 37,
    category: "POINTS_PROVIDER",
    desc: ["You can only play this card if there is at least one other player with fewer than 2 Occupations in front of them. (Your Occupation count does not matter.)"],
    cost: { wood: 1, clay: 1 },
    vp: 2,
    prerequisite: "see below",
  },
  impl: cardImpl,
})

export const H037_Outhouse_impl = H037_Outhouse.impl
