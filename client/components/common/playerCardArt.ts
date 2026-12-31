import { moorMajorDisplayNumber, officialCardDeck, officialCardDisplayNumber } from '../../../shared/projections/card-display-number'
import type { CardType } from './cardText'

export const MAJOR_ICON_SPRITE_PATH = '/assets/revised/majors_icons.jpg'

const DECK_DIRECTORIES: Readonly<Record<string, string>> = {
  A: 'deckA', B: 'deckB', C: 'deckC', D: 'deckD', E: 'deckE', F: 'deckF', G: 'deckG', H: 'deckH',
}

const PLAYER56_PORTRAITS = new Set(
  ['A', 'B', 'C', 'D'].flatMap((deck) =>
    Array.from({ length: 12 }, (_, index) => `${deck}${169 + index}`),
  ),
)

export const moorMajorArtPath = (cardId: string): string | undefined => {
  const numbering = moorMajorDisplayNumber(cardId)
  return numbering && !hasNoPrintedArt(cardId) ? `/assets/moor/major/${numbering}.png` : undefined
}

const CLASSIC_CARD_ID = /^(C[A-Z]+)(\d{3})_/

export const classicCardArtPath = (cardId: string): string | undefined => {
  const match = CLASSIC_CARD_ID.exec(cardId)
  return match ? `/assets/classic/${match[1]}/${match[1]}${match[2]}.png` : undefined
}

export const hasNoPrintedArt = (cardId: string): boolean =>
  cardId === 'Major_Moor_BiogasPlant' || cardId.startsWith('Major_Irrigation_') || officialCardDeck(cardId) === 'W'

export const officialCardArtPath = (cardId: string, cardType: CardType): string | undefined => {
  if (cardType === 'major') return moorMajorArtPath(cardId) ?? (hasNoPrintedArt(cardId) ? undefined : MAJOR_ICON_SPRITE_PATH)
  const classic = classicCardArtPath(cardId)
  if (classic) return classic
  const numbering = officialCardDisplayNumber(cardId)
  if (!numbering) return undefined
  if (PLAYER56_PORTRAITS.has(numbering)) return `/assets/player56/${numbering}.png`
  const deck = officialCardDeck(cardId)
  if (cardType === 'minor' && deck === 'M') return `/assets/moor/minor/${numbering}.png`
  const directory = deck ? DECK_DIRECTORIES[deck] : undefined
  return directory ? `/assets/revised/${directory}/${numbering}.png` : undefined
}
