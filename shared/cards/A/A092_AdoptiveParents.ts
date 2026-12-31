import { defineOccupationCard } from '../card-source'
import type { ActionFlow, GameState, PlayerState } from '../../contract/types'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookResult } from '../../actions/hooks'
import { payLeaf } from '../helpers/pay-gain-node'
import { readCardExtraData } from '../helpers/card-state'
import { newbornCount, workersAvailable } from '../../domain/player'
import type { CardImpl } from '../registry'

const CARD_ID = 'A092_AdoptiveParents'
const FORFEITED_KEY = 'forfeitedThisRound'

const isForfeited = (player: PlayerState): boolean =>
  readCardExtraData<boolean>(player, CARD_ID, FORFEITED_KEY) === true

const adoptiveAvailable = (player: PlayerState): boolean =>
  newbornCount(player) > 0 && !isForfeited(player) && player.resources.food >= 1

const anytimeGrowListener: CardListenerRegistration = {
  id: 'A92-adoptive-parents-anytime-grow',
  cardIds: [CARD_ID],
  actions: ['anytime'],
  phases: ['anytime'],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (context.state.roundPhase !== 'work') return
    if (context.pendingSourceCard === CARD_ID) return
    if (!adoptiveAvailable(context.player)) return
    if (workersAvailable(context.state, context.player) <= 0) return
    return {
      sourceCard: CARD_ID,
      flow: {
        type: 'seq',
        children: [
          payLeaf({ cardId: CARD_ID, cost: { food: 1 } }),
          {
            type: 'leaf',
            actionId: 'special-effect',
            sourceCard: CARD_ID,
            params: { kind: 'promote-first-newborn' },
          },
        ],
      },
    }
  },
}

const buildExtraTurnFlow = (): ActionFlow => ({
  type: 'xor',
  promptKey: 'ui.interactionFlowSelect',
  children: [
    {
      type: 'seq',
      choiceLabelKey: 'ui.interactionUseAbility',
      children: [
        payLeaf({ cardId: CARD_ID, cost: { food: 1 } }),
        {
          type: 'leaf',
          actionId: 'special-effect',
          sourceCard: CARD_ID,
          params: { kind: 'promote-first-newborn' },
        },
        {
          type: 'leaf',
          actionId: 'place-farmer',
          sourceCard: CARD_ID,
          actionContext: { trueAction: false },
        },
      ],
    },
    {
      type: 'seq',
      choiceLabelKey: 'ui.interactionDecline',
      children: [
        {
          type: 'leaf',
          actionId: 'special-effect',
          sourceCard: CARD_ID,
          params: { kind: 'emit-card-triggered', accepted: false, optional: true },
        },
        {
          type: 'leaf',
          actionId: 'special-effect',
          sourceCard: CARD_ID,
          params: { kind: 'set-extra-data', key: FORFEITED_KEY, value: true },
        },
      ],
    },
  ],
})

const cardImpl = {
  listeners: [anytimeGrowListener],
  effect: {
    id: CARD_ID,
    contributeExtraTurn: (_state: GameState, player: PlayerState): ActionFlow | void => {
      if (!adoptiveAvailable(player)) return
      return buildExtraTurnFlow()
    },
    countExtraTurns: (_state: GameState, player: PlayerState): number => {
      if (!adoptiveAvailable(player)) return 0
      return Math.min(newbornCount(player), player.resources.food)
    },
    onBeforeStartOfTurn: (_state, player) => {
      if (isForfeited(player)) {
        return { type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID,
          params: { kind: 'set-extra-data', key: FORFEITED_KEY, value: false } }
      }
    },
  },
  reaches: ['place-farmer'] as readonly string[],
} satisfies CardImpl

export const A092_AdoptiveParents = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Adoptive Parents',
    deck: 'A',
    number: 92,
    category: 'ACTIONS_BOOSTER',
    desc: ['For 1 <FOOD>, you can take an action with offspring in the same round you get it. If you do, the offspring does not count as "newborn".'],
    cost: {},
    players: '1+',
  },
  impl: cardImpl,
})

export const A092_AdoptiveParents_impl = A092_AdoptiveParents.impl
