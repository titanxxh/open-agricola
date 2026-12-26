import { registerAdHocAction } from '../../actions/helpers/ad-hoc-action-registry'
import { cardIdentityChoice } from '../../actions/helpers/card-choice'
import type { ActionFlow, PlayerState } from '../../contract/types'
import { cardEffectHandChangedEvent } from '../../session/private-hand-events'
import { playerHasCardCapability } from './card-type'

const HANDS = {
  occupation: { prefix: 'occ:', zone: 'occupationHand' },
  minor: { prefix: 'min:', zone: 'minorHand' },
} as const

type HandKind = keyof typeof HANDS

export const registerHandDiscard = (cardId: string, kinds: readonly HandKind[] = ['occupation', 'minor']) => {
  const actionId = `card_${cardId}_discard-from-hand`
  const cardsOf = (player: PlayerState, excludedCardId?: unknown) => kinds.flatMap(kind =>
    player[HANDS[kind].zone].filter(id => id !== excludedCardId).map(id => ({ id, kind, value: HANDS[kind].prefix + id })))

  registerAdHocAction({
    id: actionId,
    nameKey: 'actions.discard-from-hand.name',
    descriptionKey: 'actions.discard-from-hand.description',
    roundAvailable: 1,
    gainPerRound: {},
    canBeExecutedByPlayer: (_state, player, context) => cardsOf(player, context?.params?.excludeCardId).length > 0,
    execute: ({ player, params }) => {
      const options = cardsOf(player, params?.excludeCardId).map(({ id, kind, value }) => cardIdentityChoice(id, kind, value))
      if (options.length === 0) return { type: 'fail', errorKey: 'log.actionFail' }
      return { type: 'request', request: { kind: 'choice', options }, promptKey: 'ui.interactionDiscardFromHand' }
    },
    resolveChoice: ({ player, params, emitPrivateEvent }, choice) => {
      const card = cardsOf(player, params?.excludeCardId).find(({ value }) => value === choice)
      if (!card) return { type: 'fail', errorKey: 'log.actionFail', recoverable: true }
      const { zone } = HANDS[card.kind]
      player[zone] = player[zone].filter(id => id !== card.id)
      emitPrivateEvent?.(cardEffectHandChangedEvent(player.id, [card.id], card.kind, cardId, actionId))
      return { type: 'ok' }
    },
  })

  return {
    canDiscard: (player: PlayerState, excludedCardId?: string): boolean =>
      !playerHasCardCapability(player, 'preventsHandDiscard') && cardsOf(player, excludedCardId).length > 0,
    discardLeaf: (excludeCardId?: string): ActionFlow => ({
      type: 'leaf', actionId, sourceCard: cardId, ...(excludeCardId ? { params: { excludeCardId } } : {}),
    }),
  }
}
