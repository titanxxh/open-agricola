import { defineOccupationCard } from '../card-source'
import { animalKeysForState } from '../../contract/animals'
import { payGainActionFlow } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'F147_Journeyman'

const cardImpl = {
  effect: {
    id: CARD_ID,
    stageEligibility: { onRoundStart: (_state, player) => player.houseType === 'stone' },
    onRoundStart: (state, player, ctx) => {
      if (!ctx?.roundPreparation && player.houseType !== 'stone') return
      if (player.resources.food < 1) return
      return {
        type: 'xor',
        optional: true,
        children: animalKeysForState(state).map(animal =>
          payGainActionFlow({ cardId: CARD_ID, cost: { food: 1 }, gain: { [animal]: 1 } })),
      }
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F147_Journeyman = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Journeyman",
    deck: "F",
    number: 147,
    category: "LIVESTOCK_PROVIDER",
    desc: ["Once you live in a Stone House, at the start of each Round, you can pay 1 <FOOD> to buy 1 Animal of your choice."],
    cost: {},
    players: "3+",
  },
  impl: cardImpl,
})

export const F147_Journeyman_impl = F147_Journeyman.impl
