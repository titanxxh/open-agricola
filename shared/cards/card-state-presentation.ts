import type { CardStatePresentation } from '../contract/card-state'
import type { PlayerState } from '../contract/types'
import { getCardEffect } from './card-effects'
import { isDeclaredCardPresentation } from './card-source'
import { normalizeCardStatePresentation } from '../projections/card-state-presentation'
import { getCardDefinitionById } from './helpers/card-type'
import { projectDeclaredCardState } from './helpers/state-presentation'
import { getImprovementPledge } from '../domain/pledged-improvement'

export const collectCardStatePresentation = (player: PlayerState): Record<string, CardStatePresentation> => {
  const presentation: Record<string, CardStatePresentation> = {}
  const sources = new Set([
    ...player.improvements, ...player.minorPlayed, ...player.occupationPlayed,
    ...Object.keys(player.cardStates ?? {}),
  ])
  for (const cardId of sources) {
    const query = getCardEffect(cardId)?.getStatePresentation
    if (!query && !getCardDefinitionById(cardId)) continue
    const input = query && !isDeclaredCardPresentation(query) ? JSON.parse(JSON.stringify(player)) as PlayerState : player
    const facts = normalizeCardStatePresentation(query ? query(input) : projectDeclaredCardState(input, cardId))
    const pledge = getImprovementPledge(player, cardId)
    if (pledge) facts.pledge = { sourceCardId: pledge.sourceCardId }
    if (Object.keys(facts).length > 0) presentation[cardId] = facts
  }
  return presentation
}
