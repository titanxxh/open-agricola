export const FGH_DECKS_ENABLED: boolean = false

export const baseRevisedDeckIds = ['A', 'B', 'C', 'D', 'E'] as const
export const fghDeckIds = ['F', 'G', 'H'] as const

export type RevisedDeckId = typeof baseRevisedDeckIds[number] | typeof fghDeckIds[number]

export const isFghDeck = (deck: string): boolean => (fghDeckIds as readonly string[]).includes(deck)

export const exposedRevisedDeckIds = (fghDecksEnabled: boolean = FGH_DECKS_ENABLED): RevisedDeckId[] =>
  fghDecksEnabled ? [...baseRevisedDeckIds, ...fghDeckIds] : [...baseRevisedDeckIds]
