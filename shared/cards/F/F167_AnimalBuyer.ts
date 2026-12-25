import { defineOccupationCard } from '../card-source'
import type { ActionFlow } from '../../contract/types'
import type { CardImpl } from '../registry'

const CARD_ID = 'F167_AnimalBuyer'
const PRICES = { sheep: 2, boar: 3, cattle: 4 } as const
type Animal = keyof typeof PRICES
const ANIMALS = ['sheep', 'boar', 'cattle'] as const satisfies readonly Animal[]

const buy = (...animals: Animal[]): ActionFlow => ({
  type: 'leaf',
  actionId: 'exchange',
  sourceCard: CARD_ID,
  actionContext: {
    directTrade: {
      from: { food: animals.reduce((sum, animal) => sum + PRICES[animal], 0) },
      to: Object.fromEntries(animals.map(animal => [animal, animals.filter(entry => entry === animal).length])),
      sourceId: CARD_ID,
    },
  },
})

const cardImpl = {
  effect: {
    id: CARD_ID,
    onEndHarvestFieldPhase: () => ({
      type: 'xor',
      optional: true,
      children: [
        ...ANIMALS.map(animal => buy(animal)),
        ...ANIMALS.flatMap((first, index) => ANIMALS.slice(index).map(second => buy(first, second))),
      ],
    }),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F167_AnimalBuyer = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Animal Buyer",
    deck: "F",
    number: 167,
    category: "LIVESTOCK_PROVIDER",
    desc: ["At the end of the Field Phase of each Harvest, you can buy 1 or 2 Animals, paying 2/3/4 <FOOD> per <SHEEP>/<PIG>/<CATTLE>."],
    cost: {},
    players: "4+",
  },
  impl: cardImpl,
})

export const F167_AnimalBuyer_impl = F167_AnimalBuyer.impl
