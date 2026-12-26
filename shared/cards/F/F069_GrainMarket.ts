import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'

const CARD_ID = 'F069_GrainMarket'

const cardImpl = {
  listeners: [{
    id: CARD_ID + '-harvested', cardIds: [CARD_ID], actions: ['reap'], phases: ['immediatelyAfter'],
    handler: ({ extraData, player }) => extraData?.crop === 'grain' && player.resources.grain >= 1
      ? {
          sourceCard: CARD_ID,
          flow: {
            type: 'leaf', actionId: 'exchange', sourceCard: CARD_ID, optional: true,
            actionContext: { directTrade: { from: { grain: 1 }, to: { vegetable: 1 }, sourceId: CARD_ID } },
          },
        }
      : undefined,
  }],
} satisfies CardImpl

export const F069_GrainMarket = defineMinorCard({
  meta: {
    id: "F069_GrainMarket",
    name: "Grain Market",
    deck: "F",
    number: 69,
    category: "CROP_PROVIDER",
    desc: ["Immediately after each time you harvest at least 1 <GRAIN>, you can use this card to exchange exactly 1 <GRAIN> in your supply for 1 <VEGETABLE>."],
    cost: {},
    vp: 1,
    prerequisite: "3 Grain Fields",
    implemented: true,
  },
  impl: cardImpl,
})
