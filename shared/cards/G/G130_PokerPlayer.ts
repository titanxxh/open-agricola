import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { countOccupations } from '../helpers/prerequisites'
import { isCardFlagged, setCardFlag, readCardExtraData, writeCardExtraData } from '../helpers/card-state'

const CARD_ID = 'G130_PokerPlayer'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (_, p) => { setCardFlag(p, CARD_ID, countOccupations(p) === 1) },
    onRoundEnd: (s, p) => {
      if (!isCardFlagged(p, CARD_ID) || countOccupations(p) < 7 || readCardExtraData(p, CARD_ID, 'score')) return
      const points = [9, 6, 5, 3][[8, 10, 12, 14].indexOf(s.round)]
      if (points) writeCardExtraData(p, CARD_ID, 'score', points)
    },
    computeBonusScore: (_, p) => readCardExtraData<number>(p, CARD_ID, 'score') ?? 0,
  },
} satisfies CardImpl

export const G130_PokerPlayer = defineOccupationCard({
  meta: {
    id: "G130_PokerPlayer",
    name: "Poker Player",
    deck: "G",
    number: 130,
    category: "ACTIONS_BOOSTER",
    desc: ["If this is your first Occupation, during scoring, you get 9/6/5/3 <SCORE> if you have 7 Occupations in play by the end of Round 8/10/12/14."],
    cost: {},
    extraVp: true,
    players: "3+",
    implemented: true,
  },
  impl: cardImpl,
})

export const G130_PokerPlayer_impl = G130_PokerPlayer.impl
