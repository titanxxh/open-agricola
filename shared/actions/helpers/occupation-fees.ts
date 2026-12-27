import type { PlayerState } from '../../contract/types'

type OccupationFees = (player: PlayerState) => readonly number[]

const cardSpaceFees = new Map<string, OccupationFees>()

export const registerOccupationFees = (spaceId: string, fees: OccupationFees): void => {
  cardSpaceFees.set(spaceId, fees)
}

export const occupationFeeSchedule = (player: PlayerState, spaceId: string): readonly number[] => {
  const cardFees = cardSpaceFees.get(spaceId)
  if (cardFees) return cardFees(player)
  if (spaceId === 'lessons-3' || spaceId === 'lessons-56-2f') return [2]
  if (spaceId === 'lessons-4' || spaceId === 'lessons-56-variable') return [1, 1, 2]
  return [0, 1]
}
