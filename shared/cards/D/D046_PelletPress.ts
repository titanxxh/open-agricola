import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookPhase, ActionHookResult } from '../../actions/hooks'
import { isCardFlagged } from '../helpers/card-state'
import { payLeaf } from '../helpers/pay-gain-node'
import { futureMeeplesNode } from '../../actions/effects/internal/future-meeples'
import type { CardImpl } from '../registry'

const CARD_ID = 'D046_PelletPress'
const anytimeListener: CardListenerRegistration = {
  id: 'D46-pellet-press-anytime',
  cardIds: [CARD_ID],
  actions: ['anytime'],
  phases: ['anytime' as ActionHookPhase],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (isCardFlagged(context.player, CARD_ID)) return
    if (context.player.resources.reed < 1) return

    return {
      flow: {
        type: 'seq',
        children: [
          payLeaf({ cardId: CARD_ID, cost: { reed: 1 } }),
          futureMeeplesNode({
            cardId: CARD_ID,
            playerId: context.player.id,
            startRound: context.state.round + 1,
            count: 4,
            resources: { food: 1 },
          }),
          { type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID, params: { kind: 'set-flag', flag: true } },
        ],
      },
      sourceCard: CARD_ID,
    }
  },
}

const cardImpl = {
  listeners: [anytimeListener],
  effect: {
  id: CARD_ID,
  onRoundStart: () => ({ type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID, params: { kind: 'set-flag', flag: false } }),
},
  reaches: [] as readonly string[],
} satisfies CardImpl

export const D046_PelletPress = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: 'Pellet Press',
    deck: 'D',
    number: 46,
    category: 'FOOD_PROVIDER',
    desc: [
        'Once per round, you can pay 1 <REED>. If you do, place 1 <FOOD> on each of the next 4 round spaces. At the start of these rounds, you get the <FOOD>.',
      ],
    cost: { clay: 2 },
    prerequisite: '2 Occupations',
    occupationPrerequisites: { min: 2 },
    waresSalesmanGains: [{ reed: 2 }],
    placesFutureRoundGoods: true,
  },
  impl: cardImpl,
})

export const D046_PelletPress_impl = D046_PelletPress.impl
