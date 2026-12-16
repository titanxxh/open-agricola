import { defineOccupationCard } from '../../card-source'
import type { CardImpl } from '../../registry'
import type { ActionFlow } from '../../../contract/types'
import { payLeaf } from '../../helpers/pay-gain-node'

const CARD_ID = 'CWM002_AnimalBuyer'

const price = { sheep: 2, boar: 3, cattle: 4 }
const animals = ['sheep', 'boar', 'cattle'] as const

const buy = (first: keyof typeof price, second?: keyof typeof price): ActionFlow => ({
  type: 'seq',
  children: [
    payLeaf({ cardId: CARD_ID, cost: { food: price[first] + (second ? price[second] : 0) } }),
    {
      type: 'leaf', actionId: 'gain', sourceCard: CARD_ID,
      params: second && first !== second ? { [first]: 1, [second]: 1 } : { [first]: second ? 2 : 1 },
      ...(second ? { actionContext: { reorganizeAfterListeners: true } } : {}),
    },
  ],
})

const cardImpl = {
  effect: {
    id: CARD_ID,
    onEndHarvestFieldPhase: () => ({
      type: 'xor',
      optional: true,
      children: [
        ...animals.map(animal => buy(animal)),
        ...animals.flatMap((first, index) => animals.slice(index).map(second => buy(first, second))),
      ],
    }),
  },
} satisfies CardImpl

export const CWM002_AnimalBuyer = defineOccupationCard({
  meta: {
    id: 'CWM002_AnimalBuyer',
    name: "Animal Buyer",
    deck: 'CWM',
    number: 2,
    desc: ["After the field phase of each harvest, you may buy up to 2 animals in one purchase. Each <SHEEP>, <BOAR>, or <CATTLE> costs 2, 3, or 4 <FOOD>, respectively."],
    cost: {},
    vp: 0,
    prerequisite: "",
    players: '1+',
    passing: false,
    extraVp: true,
    implemented: true,
    artUrl: '/assets/classic/CWM/CWM002.png',
  },
  impl: cardImpl,
})

export const CWM002_AnimalBuyer_impl = CWM002_AnimalBuyer.impl
