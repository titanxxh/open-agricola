import { defineOccupationCard } from '../card-source'
import { collectCardsAs } from '../helpers/card-type'
import type { CardImpl } from '../registry'

const CARD_ID = 'G085_Alumnus'

const cardImpl = {
  effect: {
    id: CARD_ID,
    computeExtraRoomCapacity: player => collectCardsAs(player, 'occupation').length + player.extraOccupationsFromCards.length >= 7 ? 1 : 0,
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G085_Alumnus = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Alumnus",
    deck: "G",
    number: 85,
    category: "FARM_PLANNER",
    desc: ["Once you have 7 Occupations in play, this card provides room for one Person."],
    cost: {},
    players: "1+",
  },
  impl: cardImpl,
})

export const G085_Alumnus_impl = G085_Alumnus.impl
