import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'

const CARD_ID = 'H102_GameDesigner'

const cardImpl = {} satisfies CardImpl

export const H102_GameDesigner = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Game Designer",
    deck: "H",
    number: 102,
    category: "GOODS_PROVIDER",
    desc: ["At any time, you can exchange a set of 4 different Building Resources for 1 <FOOD>, 1 <VEGETABLE>, and 1 <SCORE>."],
    cost: {},
    extraVp: true,
    players: "1+",
    exchanges: [
      {
        from: { wood: 1, clay: 1, reed: 1, stone: 1 },
        to: { food: 1, vegetable: 1 },
        triggers: ['anytime'],
        sourceId: CARD_ID,
        sideEffect: { type: 'bonusVp', amount: 1 },
      },
    ],
  },
  presentation: { counters: ['bonusVp'] },
  impl: cardImpl,
})

export const H102_GameDesigner_impl = H102_GameDesigner.impl
