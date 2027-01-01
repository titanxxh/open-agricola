import { allMinorImprovementCards } from '../cards/catalog'
import type { GameState } from '../contract/types'
import { createSeededRng, resolveSeed, shuffleWithRng } from '../utils/rng'

const IRRIGATION_DECK = 'W'

const shuffleIrrigationMinors = (state: Pick<GameState, 'gameSeed' | 'players'>): string[] => {
  const held = new Set(state.players.flatMap(({ minorHand, minorPlayed }) => [...minorHand, ...minorPlayed]))
  const cardIds = allMinorImprovementCards.filter(({ deck }) => deck === IRRIGATION_DECK).map(({ id }) => id)
  return shuffleWithRng(cardIds, createSeededRng(resolveSeed(state.gameSeed), 'irrigation-minors')).filter(id => !held.has(id))
}

type DeckState = Pick<GameState, 'gameSeed' | 'players' | 'irrigationMinorDeck'>

export const getIrrigationMinorDeck = (state: DeckState): readonly string[] =>
  state.irrigationMinorDeck ?? shuffleIrrigationMinors(state)

export const takeTopIrrigationMinor = (state: DeckState): string | undefined => {
  const [top, ...rest] = getIrrigationMinorDeck(state)
  state.irrigationMinorDeck = rest
  return top
}
