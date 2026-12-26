import { defineOccupationCard } from '../card-source'
import { countUnusedFarmyardSpaces } from '../../domain/farmyard-usage'
import { readCardExtraData } from '../helpers/card-state'
import { gainLeaf } from '../helpers/pay-gain-node'
import { countUnusedSpacesAtWorkStart } from '../helpers/work-phase-events'
import type { CardImpl } from '../registry'

const CARD_ID = 'F118_ParquetSetter'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onWorkStart: (state, player) => ({
      type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID,
      params: { kind: 'set-extra-data', key: 'workStart', value: { round: state.round, unused: countUnusedFarmyardSpaces(player) } },
    }),
    onAllWorkersPlaced: (state, player) => {
      const start = readCardExtraData<{ round: number; unused: number }>(player, CARD_ID, 'workStart')
      const before = start?.round === state.round ? start.unused : countUnusedSpacesAtWorkStart(state, player)
      const reduced = before - countUnusedFarmyardSpaces(player)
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
