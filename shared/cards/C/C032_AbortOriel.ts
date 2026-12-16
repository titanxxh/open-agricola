import { countCardsInPlay } from '../helpers/cards-in-play'
import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'

const CARD_ID = 'C032_AbortOriel'

const cardImpl = {
  prerequisiteCheck: (_player, state) =>
    (state?.players ?? []).every(player => countCardsInPlay(player) < 5),
  reaches: [] as readonly string[],
} satisfies CardImpl

export const C032_AbortOriel = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: 'Abort Oriel',
    deck: 'C',
    number: 32,
    category: 'POINTS_PROVIDER',
    desc: ['You can no longer play this card when any player (including you) has 5 or more cards in front of them.'],
    cost: { clay: 2 },
    vp: 3,
    prerequisite: 'see below',
  },
  impl: cardImpl,
})

export const C032_AbortOriel_impl = C032_AbortOriel.impl
