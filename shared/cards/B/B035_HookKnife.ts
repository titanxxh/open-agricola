import { getAssignedAnimalsByType } from '../../domain/animals'
import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import type { ActionFlow, GameState, PlayerState } from '../../contract/types'
import { isCardFlagged } from '../helpers/card-state'
import { bonusVpLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'B035_HookKnife'
const SHEEP_THRESHOLDS = [9, 8, 7, 6, 5, 5]

const reward = (state: GameState, player: PlayerState): ActionFlow | undefined => {
  if (isCardFlagged(player, CARD_ID)) return
  const threshold = SHEEP_THRESHOLDS[state.players.length - 1] ?? 5
  if (getAssignedAnimalsByType(player, state).sheep < threshold) return
  return {
    type: 'seq',
    children: [
      { type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID, params: { kind: 'set-flag', flag: true } },
      bonusVpLeaf(CARD_ID, 2),
    ],
  }
}

const rewardOwner: CardListenerRegistration['handler'] = ({ state, ownerPlayer, player }) => {
  const flow = reward(state, ownerPlayer ?? player)
  if (flow) return { flow, sourceCard: CARD_ID }
}

const animalsListener: CardListenerRegistration = {
  id: 'B35-hook-knife-animals',
  cardIds: [CARD_ID],
  events: ['farm.animalMoved', 'resource.moved'],
  scope: 'any',
  phases: ['after'],
  mandatory: true,
  handler: rewardOwner,
}

const cardImpl = {
  listeners: [animalsListener],
  effect: {
    id: CARD_ID,
    onBuy: reward,
    stageEligibility: { onRoundStart: (state, player) => reward(state, player) !== undefined },
    onRoundStart: reward,
    onBeforeEndGame: reward,
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const B035_HookKnife = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: 'Hook Knife',
    deck: 'B',
    number: 35,
    category: 'POINTS_PROVIDER',
    desc: ['Once this game, when you have 9/8/7/6/5/5 <SHEEP> on your farm in a 1-/2-/3-/4-/5-/6- player game, you immediately get 2 bonus <SCORE>.'],
    cost: { wood: 1 },
    extraVp: true,
  },
  presentation: { counters: ['bonusVp'] },
  impl: cardImpl,
})

export const B035_HookKnife_impl = B035_HookKnife.impl
