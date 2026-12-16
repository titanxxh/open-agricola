import type { PlayerState } from '../../contract/types'

const faceDown = ':faceDown:'

export const faceDownOccupationId = (source: string, number: number) => source + faceDown + number

export const countCardsInPlay = (player: PlayerState) =>
  new Set([
    ...(player.occupationPlayed ?? []),
    ...(player.minorPlayed ?? []),
    ...(player.improvements ?? []),
    ...(player.extraOccupationsFromCards ?? []).filter(id => id.includes(faceDown)),
  ]).size
