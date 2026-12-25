import type { PlayerState } from '../../contract/types'
import { familySize } from '../../domain/player'

type StoneHouseBonusEntry = {
  id: string
  score: number
}

const computeC30 = (player: PlayerState): number =>
  player.houseType === 'stone' ? player.rooms : 0

const computeD34 = (player: PlayerState): number =>
  player.houseType === 'stone' && player.rooms > familySize(player) ? 4 : 0

const computeH30 = (player: PlayerState): number => 2 * computeC30(player)

const BONUS_CARDS = [
  { id: 'C030_HalfTimberedHouse', compute: computeC30 },
  { id: 'D034_LuxuriousHostel', compute: computeD34 },
  { id: 'H030_Mansion', compute: computeH30 },
  { id: 'H098_Chief', compute: computeC30 },
] as const

const getEntries = (player: PlayerState): StoneHouseBonusEntry[] =>
  BONUS_CARDS
    .filter((card) => player.minorPlayed.includes(card.id) || player.occupationPlayed.includes(card.id))
    .map((card) => ({ id: card.id, score: card.compute(player) }))

export const getStoneHouseBonusScore = (
  player: PlayerState,
  cardId: string,
): number => {
  const entries = getEntries(player)
  if (entries.length === 0) return 0
  const maxScore = Math.max(...entries.map((e) => e.score))
  if (maxScore <= 0) return 0
  const winner = entries.find((e) => e.score === maxScore)!
  return winner.id === cardId ? winner.score : 0
}
