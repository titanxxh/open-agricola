import { createSeededRng } from '../../utils/rng'
import type { GameState, KnownCandidateRandom, PlayerState, ProtectedObservation } from '../../contract/types'
import { readCardExtraData, writeCardExtraData, readPrivateCardData, writePrivateCardData } from './card-state'

type CardPickCache = Pick<KnownCandidateRandom, 'cardId' | 'key' | 'visibility'>

type RehearsedCardPick = {
  playerId: string
  descriptor: KnownCandidateRandom
  onRead: () => void
}

const rehearsedCardPicks = new WeakMap<GameState, RehearsedCardPick>()

/** Report consumption of the preloaded candidate at the original roll site. */
export function withRehearsedCardPick<T>(
  state: GameState,
  playerId: string,
  descriptor: KnownCandidateRandom,
  onRead: () => void,
  run: () => T,
): T {
  const previous = rehearsedCardPicks.get(state)
  rehearsedCardPicks.set(state, { playerId, descriptor, onRead })
  try {
    return run()
  } finally {
    if (previous) rehearsedCardPicks.set(state, previous)
    else rehearsedCardPicks.delete(state)
  }
}

function reportRehearsedPickOnRead(
  state: GameState, playerId: string, cache: CardPickCache, candidates: readonly unknown[],
): void {
  const rehearsed = rehearsedCardPicks.get(state)
  if (!rehearsed || rehearsed.playerId !== playerId) return
  const expected = rehearsed.descriptor
  if (cache.cardId !== expected.cardId || cache.key !== expected.key || cache.visibility !== expected.visibility) return
  if (candidates.length !== expected.candidates.length || candidates.some((value, index) => value !== expected.candidates[index])) return
  rehearsedCardPicks.delete(state)
  rehearsed.onRead()
}

export const readCachedCardPick = <T>(player: PlayerState, { cardId, key, visibility }: CardPickCache): T | undefined =>
  visibility === 'player-private' ? readPrivateCardData<T>(player, cardId, key) : readCardExtraData<T>(player, cardId, key)

export const writeCachedCardPick = (player: PlayerState, { cardId, key, visibility }: CardPickCache, pick: unknown): void => {
  if (visibility === 'player-private') writePrivateCardData(player, cardId, key, pick)
  else writeCardExtraData(player, cardId, key, pick)
}

/**
 * Roll from candidates already known to the player. String candidate IDs can
 * be rehearsed. Hidden-zone draws use their own observation primitive.
 * The caller sets `state.pendingUndoBoundary` when the player sees the pick.
 *
 * Seed derivation: one stream per roll, with rngTick incremented on each new roll. An
 * Explicit Seed keeps `gameSeed ^ rngTick`; a wide seed uses the tick as the stream label.
 * Cached results are keyed by `(cardId, key)` — replay reads the cache without advancing
 * rngTick, so history re-runs produce identical outcomes.
 */
export const rollAndCacheCardPick = <T>(
  state: GameState,
  player: PlayerState,
  cardId: string,
  key: string,
  candidates: readonly T[],
  reportProtectedObservation?: (observation: ProtectedObservation) => void,
  visibility: CardPickCache['visibility'] = 'internal',
): T => {
  const cache = { cardId, key, visibility }
  const cached = readCachedCardPick<T>(player, cache)
  if (cached !== undefined) {
    reportRehearsedPickOnRead(state, player.id, cache, candidates)
    return cached
  }
  if (candidates.length === 0) {
    throw new Error(`rollAndCacheCardPick: empty candidates for ${cardId}/${key}`)
  }
  const rngTick = (state.rngTick ?? 0) + 1
  state.rngTick = rngTick
  const rng = createSeededRng(state.gameSeed ?? 0, `card-random:${rngTick}`, (value) => value ^ rngTick)
  const idx = Math.floor(rng() * candidates.length)
  const pick = candidates[idx]!
  writeCachedCardPick(player, cache, pick)
  reportProtectedObservation?.({
    kind: 'random',
    recipientPlayerIds: [player.id],
    ...(candidates.every(candidate => typeof candidate === 'string')
      ? { knownCandidateRandom: { ...cache, candidates: [...candidates] } }
      : {}),
  })
  return pick
}
