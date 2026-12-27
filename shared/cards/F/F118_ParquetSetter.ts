import { defineOccupationCard } from '../card-source'
import { countUnusedFarmyardSpaces } from '../../domain/farmyard-usage'
import { gainLeaf } from '../helpers/pay-gain-node'
import { readWorkPhaseTally, startWorkPhaseTally } from '../helpers/work-phase-tally'
import type { CardImpl } from '../registry'

const CARD_ID = 'F118_ParquetSetter'

const cardImpl = {
  effect: {
    id: CARD_ID,
    handHooks: ['onWorkStart'],
    onWorkStart: state => startWorkPhaseTally(state, CARD_ID, countUnusedFarmyardSpaces),
    onAllWorkersPlaced: (state, player) => {
      const reduced = readWorkPhaseTally(state, player, CARD_ID) - countUnusedFarmyardSpaces(player)
      if (reduced > 0) return gainLeaf(CARD_ID, reduced >= 2 ? { wood: 1, food: 1 } : { wood: 1 })
    },
  },
} satisfies CardImpl

export const F118_ParquetSetter = defineOccupationCard({
  meta: {
    id: "F118_ParquetSetter",
    name: "Parquet Setter",
    deck: "F",
    number: 118,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["At the end of each Work Phase, if you reduced the number of your unused Farmyard spaces, you get 1 <WOOD>. If you reduced it by 2 or more spaces, you also get 1 <FOOD>."],
    cost: {},
    players: "1+",
    implemented: true,
  },
  impl: cardImpl,
})
