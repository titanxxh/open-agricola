import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { familySize } from '../../domain/player'
import { getExtraRoomCapacity } from '../card-effects'

const CARD_ID = 'H034_WoodenGable'

const cardImpl = {
  effect: {
    id: CARD_ID,
    computeBonusScore: (_state, player) => {
      const people = familySize(player)
      const rooms = player.roomTiles.length
      return people >= rooms && people <= rooms + getExtraRoomCapacity(player) ? 3 : 0
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H034_WoodenGable = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Wooden Gable",
    deck: "H",
    number: 34,
    category: "POINTS_PROVIDER",
    desc: ["During scoring, if each Room in your Farmyard holds exactly 1 Person, you get 3 <SCORE>."],
    cost: { wood: 2 },
    extraVp: true,
  },
  impl: cardImpl,
})

export const H034_WoodenGable_impl = H034_WoodenGable.impl
