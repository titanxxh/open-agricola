import {
  compareRevisedPool,
  revisedCardsNeeded,
  type RevisedPoolShortfall,
} from '../../shared/contract/card-edition'
import { cardAllowedForPlayerCount } from '../../shared/cards/player-count-filter'
import { exposedRevisedDeckIds } from '../../shared/contract/fgh-decks'
import type { CardMeta } from '../services/card-meta'
import { classicPoolMessage, countDecks, useManifestCards, type DeckCounts, type Translate } from './classic-card-setup'

export type ExtraPoolCard = { card_id: string; card_type: 'minor' | 'occupation'; card_json: Record<string, unknown> }

type RevisedSetup = Parameters<typeof revisedCardsNeeded>[0] & {
  enableCommunityDeck?: boolean
  extraCards?: readonly ExtraPoolCard[]
}

export type RevisedDeckPool =
  | { status: 'loading' | 'unavailable'; selectedDeckIds: string[] }
  | { status: 'ready'; decks: DeckCounts[]; selectedDeckIds: string[]; shortfall: RevisedPoolShortfall | null }

const revisedDeckIds: readonly string[] = exposedRevisedDeckIds()

const isRevisedPoolCard = (card: CardMeta) =>
  card.implemented !== false && (card.deck === 'community' || revisedDeckIds.includes(card.deck))

const selectedRevisedDeckIds = (chosen: readonly string[] | undefined): string[] => {
  const selected = revisedDeckIds.filter(deck => !chosen || chosen.includes(deck))
  return selected.length > 0 ? selected : [...revisedDeckIds]
}

export function useRevisedDeckPool(
  active: boolean,
  setup: RevisedSetup,
  chosenDecks: readonly string[] | undefined,
): RevisedDeckPool {
  const cards = useManifestCards(active, isRevisedPoolCard)
  const selectedDeckIds = selectedRevisedDeckIds(chosenDecks)
  if (cards === 'unavailable') return { status: 'unavailable', selectedDeckIds }
  if (!cards) return { status: 'loading', selectedDeckIds }

  const counts = countDecks(cards, setup.playerCount)
  const eligible = { occupation: 0, minor: 0 }
  for (const entry of counts) {
    if (selectedDeckIds.includes(entry.deck) || (setup.enableCommunityDeck === true && entry.deck === 'community')) {
      eligible.occupation += entry.occupation
      eligible.minor += entry.minor
    }
  }
  const extraIds = { occupation: new Set<string>(), minor: new Set<string>() }
  for (const card of setup.extraCards ?? []) {
    const players = typeof card.card_json.players === 'string' ? card.card_json.players : undefined
    if (cardAllowedForPlayerCount(players, setup.playerCount)) extraIds[card.card_type].add(card.card_id)
  }
  eligible.occupation += extraIds.occupation.size
  eligible.minor += extraIds.minor.size
  return {
    status: 'ready',
    decks: revisedDeckIds.map(deck => counts.find(entry => entry.deck === deck) ?? { deck, occupation: 0, minor: 0 }),
    selectedDeckIds,
    shortfall: compareRevisedPool(selectedDeckIds, setup.playerCount, revisedCardsNeeded(setup), eligible),
  }
}

export const revisedDeckPoolNotice = (t: Translate, pool: RevisedDeckPool): string | null =>
  pool.status === 'ready' && pool.shortfall ? classicPoolMessage(t, pool.shortfall) : null

export const revisedDeckChoice = (deckIds: readonly string[]): string[] | undefined => {
  const selected = selectedRevisedDeckIds(deckIds)
  return selected.length < revisedDeckIds.length ? selected : undefined
}

export function toggleRevisedDeck(chosen: readonly string[], deck: string): string[] {
  const next = chosen.includes(deck) ? chosen.filter(entry => entry !== deck) : [...chosen, deck]
  return next.length > 0 ? next : [...chosen]
}
