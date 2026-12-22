import { compareRevisedPool, revisedCardsNeeded, type RevisedPoolShortfall } from '../contract/card-edition'
import {
  implementedCommunityMinors,
  implementedCommunityOccupations,
  implementedMinorImprovementCards,
  implementedOccupationCards,
} from '../cards/catalog'
import { cardAllowedForPlayerCount } from '../cards/player-count-filter'
import { getCustomMinorImprovement, getCustomOccupation } from '../cards/custom-registry'
import { getRegisteredMinorImprovement, getRegisteredOccupation } from '../cards/registry-display'
import { defaultSandboxDeckIds, type DefaultSandboxDeckId, type InitialStateOptions } from './state-constants'

export type CardPool = { occupation: string[]; minor: string[] }

export const normalizeRevisedDeckIds = (deckIds?: readonly unknown[]): DefaultSandboxDeckId[] => {
  const chosen = new Set(deckIds
    ?.filter((deck): deck is string => typeof deck === 'string')
    .map((deck) => deck.trim().toUpperCase()))
  const next = defaultSandboxDeckIds.filter((deck) => chosen.has(deck))
  return next.length > 0 ? next : [...defaultSandboxDeckIds]
}

export const chosenRevisedDeckIds = (deckIds?: readonly unknown[]): DefaultSandboxDeckId[] | undefined => {
  const normalized = normalizeRevisedDeckIds(deckIds)
  return normalized.length < defaultSandboxDeckIds.length ? normalized : undefined
}

export const revisedDealPool = (
  playerCount: number,
  deckIds: readonly unknown[] | undefined,
  enableCommunityDeck: boolean,
): CardPool => {
  const allowedDecks = new Set<string>(normalizeRevisedDeckIds(deckIds))
  const allow = (players: string | undefined) =>
    cardAllowedForPlayerCount(players, playerCount)
  return {
    minor: [
      ...implementedMinorImprovementCards
        .filter((card) => allowedDecks.has(card.deck))
        .filter((card) => allow(card.players))
        .map((card) => card.id),
      ...(enableCommunityDeck
        ? implementedCommunityMinors
            .filter((card) => allow(card.players))
            .map((card) => card.id)
        : []),
    ],
    occupation: [
      ...implementedOccupationCards
        .filter((card) => allowedDecks.has(card.deck))
        .filter((card) => allow(card.players))
        .map((card) => card.id),
      ...(enableCommunityDeck
        ? implementedCommunityOccupations
            .filter((card) => allow(card.players))
            .map((card) => card.id)
        : []),
    ],
  }
}

export const withExtraCards = (
  pool: CardPool,
  playerCount: number,
  extraMinorIds: readonly string[] = [],
  extraOccupationIds: readonly string[] = [],
): CardPool => {
  const lookupPlayersField = (id: string): string | undefined =>
    getCustomMinorImprovement(id)?.players
    ?? getCustomOccupation(id)?.players
    ?? getRegisteredMinorImprovement(id)?.players
    ?? getRegisteredOccupation(id)?.players
    ?? undefined
  const allowExtra = (id: string) => cardAllowedForPlayerCount(lookupPlayersField(id), playerCount)
  return {
    minor: Array.from(new Set([...pool.minor, ...extraMinorIds.filter(allowExtra)])),
    occupation: Array.from(new Set([...pool.occupation, ...extraOccupationIds.filter(allowExtra)])),
  }
}

export const revisedPoolShortfall = (
  deckIds: readonly unknown[] | undefined,
  playerCount: number,
  needed: RevisedPoolShortfall['needed'],
  pool: CardPool,
): RevisedPoolShortfall | null => compareRevisedPool(normalizeRevisedDeckIds(deckIds), playerCount, needed, {
  occupation: pool.occupation.length,
  minor: pool.minor.length,
})

export const getRevisedDealShortfall = (options: InitialStateOptions): RevisedPoolShortfall | null => {
  if (options.cardEdition === 'classic') return null
  const playerCount = Math.max(1, Math.min(6, Math.floor(options.playerCount ?? 2)))
  const pool = withExtraCards(
    revisedDealPool(playerCount, options.deckIds, options.enableCommunityDeck === true),
    playerCount,
    options.extraMinorIds,
    options.extraOccupationIds,
  )
  return revisedPoolShortfall(options.deckIds, playerCount, revisedCardsNeeded({
    playerCount,
    draftMode: options.draftMode,
    draftPoolSize: options.draftPoolSize,
    enableFarmersOfTheMoor: options.enableFarmersOfTheMoor,
    soloHandMode: options.soloHandMode,
  }), pool)
}
