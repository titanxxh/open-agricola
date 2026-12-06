import type { PlayerState } from '../../contract/types'

const observations = new Map<string, number>()

const observationKey = (player: Pick<PlayerState, 'id'>, cardId: string, key: string) =>
  `${player.id}\u0000${cardId}\u0000${key}`

export const observe = (player: Pick<PlayerState, 'id'>, cardId: string, key = 'observedCount', delta = 1) => {
  const id = observationKey(player, cardId, key)
  observations.set(id, (observations.get(id) ?? 0) + delta)
}

export const readObservation = (player: Pick<PlayerState, 'id'>, cardId: string, key = 'observedCount'): number | undefined =>
  observations.get(observationKey(player, cardId, key))

export const clearObservations = () => {
  observations.clear()
}
