import type { CardInfoboxPart, CardStatePresentation } from '../contract/card-state'
import type { GameEvent } from '../contract/events'

/** Player id to the name shown to this viewer. */
export type PlayerNames = Readonly<Record<string, string>>

export const readCardInfoboxParts = (value: unknown): CardInfoboxPart[] | undefined => {
  if (!Array.isArray(value)) return undefined
  const parts: CardInfoboxPart[] = []
  for (const part of value as unknown[]) {
    if (!part || typeof part !== 'object' || Object.keys(part).length !== 1) return undefined
    if ('text' in part && typeof part.text === 'string') parts.push({ text: part.text })
    else if ('playerId' in part && typeof part.playerId === 'string') parts.push({ playerId: part.playerId })
    else return undefined
  }
  return parts
}

/** Names are filled in once and never read again, so a name cannot be mistaken for a part. */
export const renderCardInfoboxParts = (parts: readonly CardInfoboxPart[], names: PlayerNames): string =>
  parts.map((part) => 'text' in part ? part.text : names[part.playerId] ?? '?').join('')

/** Plain text wins: a release without parts writes only `infobox` and leaves older parts behind. */
export const cardInfoboxText = (
  facts: { infobox?: string; infoboxParts?: readonly CardInfoboxPart[] } | undefined,
  names: PlayerNames,
): string | undefined =>
  facts?.infobox ?? (facts?.infoboxParts && renderCardInfoboxParts(facts.infoboxParts, names))

export const eventInfoboxParts = (event: Extract<GameEvent, { type: 'card.infoboxChanged' }>): CardInfoboxPart[] | undefined =>
  readCardInfoboxParts(event.trigger?.infoboxParts)

export const eventInfoboxText = (event: Extract<GameEvent, { type: 'card.infoboxChanged' }>, names: PlayerNames): string => {
  const parts = eventInfoboxParts(event)
  return parts ? renderCardInfoboxParts(parts, names) : event.text
}

/** Replaces a log entry's parts with the text they show. */
export const fillLogInfoboxText = (params: Record<string, unknown>, names: PlayerNames): Record<string, unknown> => {
  const parts = readCardInfoboxParts(params.textParts)
  if (!parts) return params
  const { textParts: _parts, ...rest } = params
  return { ...rest, text: renderCardInfoboxParts(parts, names) }
}

/** Viewer Builds of v1 Replays read only plain text, so v1 responses carry the filled text instead of parts. */
export const fillEventInfoboxText = (event: GameEvent, names: PlayerNames): GameEvent => {
  if (event.type !== 'card.infoboxChanged' || !eventInfoboxParts(event)) return event
  const { trigger: { infoboxParts: _parts, ...trigger } = {}, ...rest } = event
  return { ...rest, text: eventInfoboxText(event, names), ...(Object.keys(trigger).length > 0 ? { trigger } : {}) }
}

export const fillCardInfoboxTexts = (
  presentation: Record<string, CardStatePresentation>,
  names: PlayerNames,
): Record<string, CardStatePresentation> =>
  Object.fromEntries(Object.entries(presentation).map(([cardId, facts]) => {
    if (!facts.infoboxParts) return [cardId, facts]
    const { infoboxParts: _parts, ...rest } = facts
    return [cardId, { ...rest, infobox: cardInfoboxText(facts, names) }]
  }))
