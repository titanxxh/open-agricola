import type { PlayerState } from '../../contract/types.ts'
import type { CustomCardDef } from '../../contract/protocol/game.ts'
import type { SessionCardContext } from '../../cards/session-card-context.ts'

export const getCustomCardDefs = (
  sessionCardContext: SessionCardContext | null,
): CustomCardDef[] => {
  if (!sessionCardContext) return []
  const defs: CustomCardDef[] = []
  const artUrls = sessionCardContext.customArtUrls
  for (const [id, card] of sessionCardContext.customMinors) {
    defs.push({ cardType: 'minor', cardJson: card, artUrl: artUrls.get(id) ?? null })
  }
  for (const [id, card] of sessionCardContext.customOccupations) {
    defs.push({ cardType: 'occupation', cardJson: card, artUrl: artUrls.get(id) ?? null })
  }
  return defs
}

export const updatePlayerName = (
  player: PlayerState | undefined,
  name: string,
): void => {
  if (player && name.trim()) {
    player.name = name.trim()
    player.nameIsDefault = false
  }
}
