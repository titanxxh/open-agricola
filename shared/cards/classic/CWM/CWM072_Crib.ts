import { defineMinorCard } from '../../card-source'
import type { CardImpl } from '../../registry'
import { readCardExtraData } from '../../helpers/card-state'
import { gainLeaf, payGainActionFlow } from '../../helpers/pay-gain-node'

const CARD_ID = 'CWM072_Crib'

const cardImpl = {
  listeners: [
    {
      id: CARD_ID + '-growth',
      cardIds: [CARD_ID],
      zones: ['hand', 'played'],
      actions: ['family-growth'],
      phases: ['after'],
      mandatory: true,
      handler: ({ state }) => ({
        countCardUse: false,
        flow: {
          type: 'leaf',
          actionId: 'special-effect',
          sourceCard: CARD_ID,
          params: { kind: 'set-extra-data', key: 'growth', value: state.round, silent: true },
        },
      }),
    },
  ],
  effect: {
    id: CARD_ID,
    onAllWorkersPlaced: (state, player) =>
      readCardExtraData(player, CARD_ID, 'growth') === state.round
        ? {
            type: 'xor',
            optional: true,
            children: [
              gainLeaf(CARD_ID, { food: 2 }),
              payGainActionFlow({ cardId: CARD_ID, cost: { food: 2 }, gain: { score: 1 } }),
            ],
          }
        : undefined,
  },
} satisfies CardImpl

export const CWM072_Crib = defineMinorCard({
  meta: {
    id: 'CWM072_Crib',
    name: "Crib",
    deck: 'CWM',
    number: 72,
    desc: ["At the end of each work phase, if you took a __Family Growth__ action that round, you may either get 2 <FOOD> or pay 2 <FOOD> for 1 bonus <SCORE>."],
    cost: {
      wood: 2,
    },
    vp: 0,
    prerequisite: "",
    passing: false,
    extraVp: false,
    implemented: true,
    artUrl: '/assets/classic/CWM/CWM072.png',
  },
  impl: cardImpl,
})

export const CWM072_Crib_impl = CWM072_Crib.impl
