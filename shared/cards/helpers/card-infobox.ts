import type { CardInfoboxPart } from '../../contract/card-state'
import type { EventSink } from '../../contract/events'
import type { PlayerState } from '../../contract/types'
import { writeCardInfobox } from './card-state'

/** Shows plain text, or parts that name players by id, on a card and tells everyone about it. */
export const publishCardInfobox = (
  eventSink: EventSink | undefined,
  target: PlayerState,
  cardId: string,
  content: string | CardInfoboxPart[],
): void => {
  writeCardInfobox(target, cardId, content)
  eventSink?.emit<'card.infoboxChanged'>({
    type: 'card.infoboxChanged',
    sourceCardId: cardId,
    cardId,
    text: typeof content === 'string' ? content : '',
    ...(typeof content === 'string' ? {} : { trigger: { infoboxParts: content } }),
    targetPlayerId: target.id,
  })
}
