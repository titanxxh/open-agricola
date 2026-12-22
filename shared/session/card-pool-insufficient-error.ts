import { formatCardPoolShortfall, type CardPoolErrorCode, type CardPoolShortfall } from '../contract/card-edition'

export class CardPoolInsufficientError extends Error {
  readonly code: CardPoolErrorCode
  readonly shortfall: CardPoolShortfall

  constructor(shortfall: CardPoolShortfall) {
    super(formatCardPoolShortfall(shortfall))
    this.name = 'CardPoolInsufficientError'
    this.code = shortfall.code
    this.shortfall = shortfall
  }
}
