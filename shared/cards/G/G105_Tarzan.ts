import { defineOccupationCard } from '../card-source'
import { animalKeysForState } from '../../contract/animals'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'G105_Tarzan'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onEndHarvest: (state, player) => {
      if (player.resources.food < 6) return
      return {
        type: 'xor',
        children: animalKeysForState(state).map(animal => ({
          ...gainLeaf(CARD_ID, { [animal]: 1 }),
          choiceLabelKey: `resources.${animal}`,
        })),
      }
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G105_Tarzan = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Tarzan",
    deck: "G",
    number: 105,
    category: "GOODS_PROVIDER",
    desc: ["At the end of the Breeding Phase of each Harvest, if you have at least 6 <FOOD> in your supply, you get 1 Animal of your choice."],
    cost: {},
    players: "1+",
  },
  impl: cardImpl,
})

export const G105_Tarzan_impl = G105_Tarzan.impl
