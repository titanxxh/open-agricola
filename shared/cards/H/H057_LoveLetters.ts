import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { readCardExtraData, writeCardExtraData } from '../helpers/card-state'
import { gainLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'H057_LoveLetters'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (s, p) => { writeCardExtraData(p, CARD_ID, 'played', s.round) },
  },
  listeners: [{
    id: CARD_ID, cardIds: [CARD_ID], actions: ['family-growth'], phases: ['after'], requiresTrueAction: true, mandatory: true,
    handler: ({ player, state }) => {
      const start = readCardExtraData<number>(player, CARD_ID, 'played')
      if (!start || readCardExtraData(player, CARD_ID, 'paid') === state.round) return
      const food = [2, 3, 5][state.round - start - 1]
      if (!food) return
      return { sourceCard: CARD_ID, flow: { type: 'seq', children: [
        { type: 'leaf', sourceCard: CARD_ID, actionId: 'special-effect', params: { kind: 'set-extra-data', key: 'paid', value: state.round } },
        gainLeaf(CARD_ID, { food }),
      ] } }
    },
  }],
} satisfies CardImpl

export const H057_LoveLetters = defineMinorCard({
  meta: {
    id: "H057_LoveLetters",
    name: "Love Letters",
    deck: "H",
    number: 57,
    category: "FOOD_PROVIDER",
    desc: ["If you take a __Family Growth__ action next Round, the Round after next or the Round after that, you get 2, 3 or 5 <FOOD>, respectively."],
    cost: {},
    prerequisite: "2 Improvements",
    improvementPrerequisites: { min: 2 },
    implemented: true,
  },
  impl: cardImpl,
})

export const H057_LoveLetters_impl = H057_LoveLetters.impl
