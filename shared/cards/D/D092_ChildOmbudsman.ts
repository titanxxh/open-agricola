import { defineOccupationCard } from '../card-source'
import type { CardListenerContext, CardListenerRegistration } from '../card-listeners'
import type { ActionHookPhase, ActionHookResult } from '../../actions/hooks'
import { readCardExtraData } from '../helpers/card-state'
import { canStartGrantedAction } from '../helpers/granted-action'
import { familySize } from '../../domain/player'
import { getExtraRoomCapacity } from '../card-effects'
import type { CardImpl } from '../registry'
import type { PlayerState } from '../../contract/types'

const CARD_ID = 'D092_ChildOmbudsman'
const effectiveRooms = (player: PlayerState) =>
  player.rooms + getExtraRoomCapacity(player)

const afterPlaceFarmerListener: CardListenerRegistration = {
  id: 'D92-after-place-farmer',
  cardIds: [CARD_ID],
  phases: ['after' as ActionHookPhase],
  actions: ['place-farmer'],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (context.state.round < 5) return
    if (effectiveRooms(context.player) <= familySize(context.player)) return
    if (!canStartGrantedAction({ cardId: CARD_ID, actionId: 'family-growth' }, context.state, context.player, context.actionHooks)) return

    return {
      flow: {
        type: 'seq',
        optional: true,
        choiceLabelKey: 'cards.D092_ChildOmbudsman.choice',
        children: [
          {
            type: 'leaf',
            actionId: 'special-effect',
            sourceCard: CARD_ID,
            params: {
              kind: 'increment-extra-data',
              key: 'negativeScore',
              amount: 2,
            },
          },
          {
            type: 'leaf',
            actionId: 'family-growth',
            sourceCard: CARD_ID,
          },
        ],
      },
      sourceCard: CARD_ID,
    }
  },
}

const cardImpl = {
  listeners: [afterPlaceFarmerListener],
  effect: {
    id: CARD_ID,
    computeBonusScore: (_state, player) => {
      return -(readCardExtraData<number>(player, CARD_ID, 'negativeScore') ?? 0)
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const D092_ChildOmbudsman = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Child Ombudsman',
    deck: 'D',
    number: 92,
    category: 'ACTIONS_BOOSTER',
    desc: ['From round 5 on, if you have room in your house, at the end of each person action, you can take a __Family Growth__ action with that person. If you do, you get 2 negative <SCORE>.'],
    cost: {},
    players: '1+',
    extraVp: true,
  },
  impl: cardImpl,
})

export const D092_ChildOmbudsman_impl = D092_ChildOmbudsman.impl
