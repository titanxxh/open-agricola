import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { getAccumulationCollection } from '../helpers/event-provenance'
import { gainLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'G137_Bowyer'

const REWARDS = { sheep: 'food', boar: 'wood', cattle: 'stone' } as const

const cardImpl = {
  listeners: [{
    id: CARD_ID, cardIds: [CARD_ID], actions: ['collect'], phases: ['after'], scope: 'opponent', mandatory: true,
    handler: ctx => {
      const collection = getAccumulationCollection(ctx)
      const animals = (['sheep', 'boar', 'cattle'] as const)
      if (!collection || !animals.some(animal => (collection.space.gainPerRound[animal] ?? 0) > 0)) return
      const gains = animals.filter(animal => (collection.resources[animal] ?? 0) > 0).map(animal => [REWARDS[animal], 1])
      if (gains.length) return { sourceCard: CARD_ID, flow: gainLeaf(CARD_ID, Object.fromEntries(gains)) }
    },
  }],
} satisfies CardImpl

export const G137_Bowyer = defineOccupationCard({
  meta: {
    id: "G137_Bowyer",
    name: "Bowyer",
    deck: "G",
    number: 137,
    category: "GOODS_PROVIDER",
    desc: ["Each time another player takes <SHEEP>/<PIG>/<CATTLE> from an Animal accumulation space, you get 1 <FOOD>/<WOOD>/<STONE>."],
    cost: {},
    players: "3+",
    implemented: true,
  },
  impl: cardImpl,
})
