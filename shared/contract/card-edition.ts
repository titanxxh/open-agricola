export type CardEdition = 'revised' | 'classic'

export const CLASSIC_EDITION_ENABLED: boolean = false

export type ClassicPoolErrorCode = 'classic_pool_insufficient'

export type RevisedPoolErrorCode = 'revised_pool_insufficient'

export type ClassicAdmissionErrorCode = 'classic_edition_disabled' | 'classic_edition_incompatible' | ClassicPoolErrorCode

export type CardPoolErrorCode = ClassicPoolErrorCode | RevisedPoolErrorCode

export type CardEditionAdmissionErrorCode = ClassicAdmissionErrorCode | RevisedPoolErrorCode

export type ClassicCardCounts = { occupation: number; minor: number }

export type ClassicPoolShortfall = {
  code: ClassicPoolErrorCode
  playerCount: number
  classicDeckIds: string[]
  needed: ClassicCardCounts
  eligible: ClassicCardCounts
}

export type RevisedPoolShortfall = {
  code: RevisedPoolErrorCode
  playerCount: number
  deckIds: string[]
  needed: ClassicCardCounts
  eligible: ClassicCardCounts
}

export type CardPoolShortfall = ClassicPoolShortfall | RevisedPoolShortfall

export const classicCardsNeededPerType = (setup: {
  playerCount: number
  draftMode?: 'none' | 'simultaneous'
  draftPoolSize?: number
}): number => setup.playerCount * (setup.draftMode === 'simultaneous' ? Math.floor(setup.draftPoolSize ?? 7) : 7)

export const revisedCardsNeeded = (setup: {
  playerCount: number
  draftMode?: 'none' | 'simultaneous'
  draftPoolSize?: number
  enableFarmersOfTheMoor?: boolean
  soloHandMode?: 'random' | 'choose-7'
}): ClassicCardCounts => {
  if (setup.playerCount === 1) {
    const choose = setup.soloHandMode === 'choose-7'
    return { occupation: choose ? 10 : 7, minor: setup.enableFarmersOfTheMoor ? (choose ? 4 : 3) : choose ? 10 : 7 }
  }
  if (setup.enableFarmersOfTheMoor) return { occupation: setup.playerCount * 7, minor: setup.playerCount * 3 }
  const perType = classicCardsNeededPerType(setup)
  return { occupation: perType, minor: perType }
}

export function compareRevisedPool(
  deckIds: readonly string[],
  playerCount: number,
  needed: ClassicCardCounts,
  eligible: ClassicCardCounts,
): RevisedPoolShortfall | null {
  if (eligible.occupation >= needed.occupation && eligible.minor >= needed.minor) return null
  return { code: 'revised_pool_insufficient', playerCount, deckIds: [...deckIds], needed: { ...needed }, eligible }
}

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

export const cardPoolMessageParams = (shortfall: CardPoolShortfall) => ({
  decks: (shortfall.code === 'classic_pool_insufficient' ? shortfall.classicDeckIds : shortfall.deckIds).join(', '),
  players: shortfall.playerCount,
  neededOccupations: shortfall.needed.occupation,
  neededMinors: shortfall.needed.minor,
  eligibleOccupations: shortfall.eligible.occupation,
  eligibleMinors: shortfall.eligible.minor,
})

export function formatCardPoolShortfall(shortfall: CardPoolShortfall): string {
  const { decks, players, neededOccupations, neededMinors, eligibleOccupations, eligibleMinors } = cardPoolMessageParams(shortfall)
  return `${shortfall.code === 'classic_pool_insufficient' ? 'Classic decks' : 'Decks'} ${decks} cannot fill ${players} hands: need ${neededOccupations} occupations and ${neededMinors} minor improvements, have ${eligibleOccupations} and ${eligibleMinors} eligible cards`
}
