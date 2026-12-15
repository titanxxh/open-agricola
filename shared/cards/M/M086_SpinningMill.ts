import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { getAssignedAnimalsByType } from '../../domain/animals'
import { readCardExtraData, writeCardExtraData } from '../helpers/card-state'
import type { GameState, PlayerState } from '../../contract/types'

const CARD_ID = 'M086_SpinningMill'

const computeHarvestHeatingRoomDiscount = (state: GameState, player: PlayerState): number =>
  Math.floor(getAssignedAnimalsByType(player, state).sheep / 2)

const cardImpl = {
  effect: {
    id: CARD_ID,
    computeHarvestHeatingRoomDiscount,
    onStartHarvestFeedingPhase: (state, player) => {
      if (readCardExtraData(player, CARD_ID, 'heatingRoomDiscountRound') === state.round) return
      writeCardExtraData(player, CARD_ID, 'heatingRoomDiscount', 0)
      writeCardExtraData(player, CARD_ID, 'heatingRoomDiscountRound', state.round)
    },
    onHarvestFieldPhase: (state, player) => {
      writeCardExtraData(player, CARD_ID, 'heatingRoomDiscount', computeHarvestHeatingRoomDiscount(state, player))
      writeCardExtraData(player, CARD_ID, 'heatingRoomDiscountRound', state.round)
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const M086_SpinningMill = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Spinning Mill",
    deck: "M",
    number: 86,
    category: "GOODS_PROVIDER",
    desc: [
        "For every 2 <SHEEP> that you have in the field phase of each harvest, you pay 1 <FUEL> less to heat your house in the feeding phase of that harvest, but not less than 0 <FUEL>."
    ],
    cost: {
        "wood": 2,
        "clay": 2
    },
    vp: 2,
    prerequisite: "1 Sheep",
    implemented: true,
    requiresFarmersOfTheMoor: true,
  },
  impl: cardImpl,
})

export const M086_SpinningMill_impl = M086_SpinningMill.impl
