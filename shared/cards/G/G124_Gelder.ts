import { defineOccupationCard } from '../card-source'
import { BASE_ANIMAL_KEYS } from '../../contract/animals'
import type { CardListenerRegistration } from '../card-listeners'
import { getStoredResource } from '../helpers/card-storage'
import { bonusVpLeaf, gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'G124_Gelder'
const listener: CardListenerRegistration = {
  id: 'G124-gelder-before-animal-space',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: 'all',
  handler: ({ player, space }) => {
    if (!BASE_ANIMAL_KEYS.some(animal => (space.gainPerRound[animal] ?? 0) > 0)) return
    if (BASE_ANIMAL_KEYS.reduce((sum, animal) => sum + space.resources[animal], 0) !== 1) return
    if (getStoredResource(player, CARD_ID, 'food') === 0) return
    return {
      flow: {
        type: 'seq',
        optional: true,
        children: [
          {
            type: 'leaf',
            actionId: 'special-effect',
            sourceCard: CARD_ID,
            params: { kind: 'increment-counter', key: 'food', amount: -1 },
          },
          gainLeaf(CARD_ID, { stone: 1 }),
          bonusVpLeaf(CARD_ID),
        ],
      },
      sourceCard: CARD_ID,
    }
  },
}

const cardImpl = {
  listeners: [listener],
  effect: {
    id: CARD_ID,
    onBuy: () => ({ type: 'leaf', actionId: 'store-on-card', sourceCard: CARD_ID, params: { food: 4 } }),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G124_Gelder = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Gelder",
    deck: "G",
    number: 124,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Place 4 <FOOD> on this card. Each time you use an Animal accumulation space with exactly 1 Animal on it, you can remove exactly 1 of that <FOOD> to get 1 <STONE> and 1 <SCORE>."],
    cost: {},
    extraVp: true,
    players: "1+",
  },
  presentation: { counters: ['food', 'bonusVp'] },
  impl: cardImpl,
})

export const G124_Gelder_impl = G124_Gelder.impl
