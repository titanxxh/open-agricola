import type { GameState, PlayerState } from '../../contract/types'
import { returnMajorImprovementToSupply } from '../major/supply'
import { clearImprovementTypeOverride } from '../../domain/player'
import { assertImprovementCanLeave } from '../../domain/pledged-improvement'
import { discardStoredResources } from './card-storage'

export const returnCardToBoard = (
  player: PlayerState,
  cardId: string,
  state?: Pick<GameState, 'availableMajorImprovements' | 'majorImprovementSupply'>,
): void => {
  assertImprovementCanLeave(player, cardId)
  const improvementIndex = player.improvements.indexOf(cardId)
  if (improvementIndex > -1) {
    player.improvements.splice(improvementIndex, 1)
    clearImprovementTypeOverride(player, cardId)
    discardStoredResources(player, cardId)
    if (state) returnMajorImprovementToSupply(state, cardId)
  }
  if (player.occupationPlayed.includes(cardId)) {
    player.occupationPlayed = player.occupationPlayed.filter(id => id !== cardId)
    delete player.cardStates?.[cardId]
  }
  const minorPlayedIndex = player.minorPlayed.indexOf(cardId)
  if (minorPlayedIndex > -1) {
    player.minorPlayed.splice(minorPlayedIndex, 1)
    if (player.extraOccupationsFromCards) {
      player.extraOccupationsFromCards = player.extraOccupationsFromCards.filter(
        (id) => id !== cardId,
      )
    }
    if (player.cardStates) {
      delete player.cardStates[cardId]
    }
  }
}
