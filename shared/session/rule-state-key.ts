import { canonicalJson } from '../contract/authoritative-command'
import type { GameState, PlayerState } from '../contract/types'
import { playerPreferences } from '../domain/player-preferences'

export const ruleStateKey = (state: GameState): string => {
  const {
    log: _log,
    publicEventArchive: _publicEventArchive,
    nextEventSeq: _nextEventSeq,
    nextPublicEventArchivePacketSeq: _nextPublicEventArchivePacketSeq,
    ...rules
  } = state
  return canonicalJson({
    ...rules,
    events: rules.events.filter((event) => event.type !== 'continuation.restored' && event.type !== 'anytime.completed'),
    players: rules.players.map(({ name: _name, nameIsDefault: _nameIsDefault, ...player }) => player),
  })
}

const withEffectivePreferences = (player: PlayerState) => ({ ...player, preferences: playerPreferences(player) })

export const failureStateKey = (state: GameState): string =>
  ruleStateKey({ ...state, players: state.players.map(withEffectivePreferences) })

export const restoreFailureStateKey = (key: string): string => {
  try {
    const saved = JSON.parse(key) as Pick<GameState, 'players'>
    if (saved.players.every(player => player.preferences)) return key
    return canonicalJson({ ...saved, players: saved.players.map(withEffectivePreferences) })
  } catch {
    return key
  }
}
