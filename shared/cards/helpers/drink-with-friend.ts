import type { ActionSpaceUseStartedEvent } from '../../contract/events'
import { readCurrentSpaceUse } from '../../domain/action-space-use'
import type { CardListenerContext, CardListenerRegistration } from '../card-listeners'
import { readPrivateCardData } from './card-state'

type HandBeforeDraw = { useId: string; minorHand: string[] }

const HAND_BEFORE_DRAW = 'handBeforeDraw'

const drinkingUse = (context: CardListenerContext, spaceId: unknown): ActionSpaceUseStartedEvent | undefined => {
  const use = readCurrentSpaceUse(context, String(spaceId))?.use
  return use?.ciderWith ? use : undefined
}

const readHandBeforeDraw = ({ player }: CardListenerContext, cardId: string, useId: string): HandBeforeDraw | undefined => {
  const record = readPrivateCardData<HandBeforeDraw>(player, cardId, HAND_BEFORE_DRAW)
  return record?.useId === useId ? record : undefined
}

export const recordHandBeforeDraw = (cardId: string): CardListenerRegistration => ({
  id: `${cardId}-hand-before-draw`,
  cardIds: [cardId],
  phases: ['after'],
  actions: ['pay'],
  mandatory: true,
  handler: context => {
    const useId = drinkingUse(context, context.params?.sourceActionId)?.useId
    if (!useId || readHandBeforeDraw(context, cardId, useId)) return
    const value: HandBeforeDraw = { useId, minorHand: [...context.player.minorHand] }
    return {
      sourceCard: cardId,
      countCardUse: false,
      flow: { type: 'leaf', actionId: 'special-effect', sourceCard: cardId, params: { kind: 'set-private-data', key: HAND_BEFORE_DRAW, value } },
    }
  },
})

export const getCardDrawnWithFriend = (context: CardListenerContext, cardId: string): string | undefined => {
  const useId = drinkingUse(context, context.space.id)?.useId
  const before = useId === undefined ? undefined : readHandBeforeDraw(context, cardId, useId)
  return before && context.player.minorHand.find(id => !before.minorHand.includes(id))
}
