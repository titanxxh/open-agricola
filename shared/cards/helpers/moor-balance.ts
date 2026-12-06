import { isMoorBalanceRulesEnabled } from '../../contract/game-variants'
import type { GameState } from '../../contract/types'
import { getMajorCardMetadata } from '../major/metadata'

export const countsForMoorBalanceRules = (state: GameState, cardId: string): boolean =>
  !isMoorBalanceRulesEnabled(state) || getMajorCardMetadata(cardId)?.requiresFarmersOfTheMoor !== true
