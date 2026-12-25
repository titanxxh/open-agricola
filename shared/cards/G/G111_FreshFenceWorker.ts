import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { getPastureAnimalCounts } from '../../domain/pasture'
import { animalKeysForState } from '../../contract/animals'
import { gainLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'G111_FreshFenceWorker'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onRoundStart: (state, player) => {
      const count = player.pastures.filter(p => !Object.values(getPastureAnimalCounts(p)).some(n => n > 0)).length
      if (count === 1) return gainLeaf(CARD_ID, { food: 1 })
      if (count === 3) return gainLeaf(CARD_ID, { sheep: 1 })
      if (count === 4) return gainLeaf(CARD_ID, { grain: 1 })
      if (count === 5) return {
        type: 'xor', children: animalKeysForState(state).map(animal => gainLeaf(CARD_ID, { [animal]: 1 })),
      }
    },
  },
} satisfies CardImpl

export const G111_FreshFenceWorker = defineOccupationCard({
  meta: {
    id: "G111_FreshFenceWorker",
    name: "Fresh Fence Worker",
    deck: "G",
    number: 111,
    category: "FOOD_PROVIDER",
    desc: ["At the start of each Round, if you have exactly 1/3/4/5 empty Pastures on your Farmyard board, you get 1 <FOOD>/<SHEEP>/<GRAIN>/Animal of your choice."],
    cost: {},
    players: "1+",
    implemented: true,
  },
  impl: cardImpl,
})

export const G111_FreshFenceWorker_impl = G111_FreshFenceWorker.impl
