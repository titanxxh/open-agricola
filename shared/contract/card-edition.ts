export type CardEdition = 'revised' | 'classic'

export const CLASSIC_EDITION_ENABLED: boolean = false

export type ClassicPoolErrorCode = 'classic_pool_insufficient'

export type ClassicAdmissionErrorCode = 'classic_edition_disabled' | 'classic_edition_incompatible' | ClassicPoolErrorCode

export type ClassicCardCounts = { occupation: number; minor: number }

export type ClassicPoolShortfall = {
  code: ClassicPoolErrorCode
  playerCount: number
  classicDeckIds: string[]
  needed: ClassicCardCounts
  eligible: ClassicCardCounts
}

export const classicCardsNeededPerType = (setup: {
  playerCount: number
  draftMode?: 'none' | 'simultaneous'
  draftPoolSize?: number
}): number => setup.playerCount * (setup.draftMode === 'simultaneous' ? Math.floor(setup.draftPoolSize ?? 7) : 7)

export function defaultClassicDeckIds(selectable: readonly string[]): string[] {
  const preferred = ['CE', 'CI', 'CK'].filter(deck => selectable.includes(deck))
  return preferred.length > 0 ? preferred : [...selectable]
}

export function compareClassicPool(
  classicDeckIds: readonly string[],
  playerCount: number,
  neededPerType: number,
  eligible: ClassicCardCounts,
): ClassicPoolShortfall | null {
  if (eligible.occupation >= neededPerType && eligible.minor >= neededPerType) return null
  return {
    code: 'classic_pool_insufficient',
    playerCount,
    classicDeckIds: [...classicDeckIds],
    needed: { occupation: neededPerType, minor: neededPerType },
    eligible,
  }
}

export const classicPoolMessageParams = (shortfall: ClassicPoolShortfall) => ({
  decks: shortfall.classicDeckIds.join(', '),
  players: shortfall.playerCount,
  neededOccupations: shortfall.needed.occupation,
  neededMinors: shortfall.needed.minor,
  eligibleOccupations: shortfall.eligible.occupation,
  eligibleMinors: shortfall.eligible.minor,
})

export function formatClassicPoolShortfall(shortfall: ClassicPoolShortfall): string {
  const { decks, players, neededOccupations, neededMinors, eligibleOccupations, eligibleMinors } = classicPoolMessageParams(shortfall)
  return `Classic decks ${decks} cannot fill ${players} hands: need ${neededOccupations} occupations and ${neededMinors} minor improvements, have ${eligibleOccupations} and ${eligibleMinors} eligible cards`
}
