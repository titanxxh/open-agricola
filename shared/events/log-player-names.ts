import { fillLogInfoboxText } from '../projections/card-infobox'
import type { LogEntry } from '../contract/types'

export const logPlayerRefs = ({ playerId, playerRefs, params }: LogEntry): Record<string, string | undefined> => {
  const player = typeof params?.playerId === 'string' ? params.playerId : playerId
  return {
    player,
    playerName: player,
    fromPlayer: typeof params?.fromPlayerId === 'string' ? params.fromPlayerId : undefined,
    toPlayer: typeof params?.toPlayerId === 'string' ? params.toPlayerId : undefined,
    ...playerRefs,
  }
}

/** Resolve display text by identity without changing the authoritative log cache. */
export const resolveLogPlayerNames = (
  entry: LogEntry,
  playerNames: Readonly<Record<string, string>>,
): LogEntry => {
  if (!entry.params) return entry
  const params = { ...fillLogInfoboxText(entry.params, playerNames) }
  for (const [key, playerId] of Object.entries(logPlayerRefs(entry))) {
    if (playerId && typeof params[key] === 'string' && playerNames[playerId] !== undefined) {
      params[key] = playerNames[playerId]
    }
  }
  return { ...entry, params }
}
