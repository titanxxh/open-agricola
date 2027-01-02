import { expansionMajorDisplayNumber, officialCardDeck, officialCardDisplayNumber } from '../../../shared/projections/card-display-number'
import type { CardType } from './cardText'

export const MAJOR_ICON_SPRITE_PATH = '/assets/revised/majors_icons.jpg'

const DECK_DIRECTORIES: Readonly<Record<string, string>> = {
  A: 'deckA', B: 'deckB', C: 'deckC', D: 'deckD', E: 'deckE', F: 'deckF', G: 'deckG', H: 'deckH',
}

const EXPANSION_DIRECTORIES: Readonly<Record<string, string>> = { M: 'moor', W: 'irrigation' }

const PLAYER56_PORTRAITS = new Set(
  ['A', 'B', 'C', 'D'].flatMap((deck) =>
    Array.from({ length: 12 }, (_, index) => `${deck}${169 + index}`),
  ),
)

export const expansionMajorArtPath = (cardId: string): string | undefined => {
  const numbering = expansionMajorDisplayNumber(cardId)
  return numbering ? `/assets/${EXPANSION_DIRECTORIES[numbering[0]!]}/major/${numbering}.png` : undefined
}

export const millTileArtPath = (cardId: string): string =>
  `/assets/irrigation/mills/${expansionMajorDisplayNumber(cardId)}.webp`

const CLASSIC_CARD_ID = /^(C[A-Z]+)(\d{3})_/

export const classicCardArtPath = (cardId: string): string | undefined => {
  const match = CLASSIC_CARD_ID.exec(cardId)
  return match ? `/assets/classic/${match[1]}/${match[1]}${match[2]}.png` : undefined
}

export const officialCardArtPath = (cardId: string, cardType: CardType): string | undefined => {
  if (cardType === 'major') return expansionMajorArtPath(cardId) ?? MAJOR_ICON_SPRITE_PATH
  const classic = classicCardArtPath(cardId)
  if (classic) return classic
  const numbering = officialCardDisplayNumber(cardId)
  if (!numbering) return undefined
  if (PLAYER56_PORTRAITS.has(numbering)) return `/assets/player56/${numbering}.png`
  const deck = officialCardDeck(cardId)
  const expansion = deck && EXPANSION_DIRECTORIES[deck]
  if (cardType === 'minor' && expansion) return `/assets/${expansion}/minor/${numbering}.png`
  const directory = deck ? DECK_DIRECTORIES[deck] : undefined
  return directory ? `/assets/revised/${directory}/${numbering}.png` : undefined
}
