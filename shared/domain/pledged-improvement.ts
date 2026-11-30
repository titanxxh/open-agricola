import type { ImprovementPledge, PlayerState } from '../contract/types'

/** A Pledged Improvement keeps its pledge in its own Card State (ADR 0058). */
export const getImprovementPledge = (
  player: Pick<PlayerState, 'cardStates'>,
  cardId: string,
): ImprovementPledge | undefined => {
  const pledge = player.cardStates?.[cardId]?.pledge
  return pledge && typeof pledge.sourceCardId === 'string' ? pledge : undefined
}

export const isImprovementPledged = (player: Pick<PlayerState, 'cardStates'>, cardId: string): boolean =>
  getImprovementPledge(player, cardId) !== undefined

/** Every path that moves an improvement out of play asserts this; sources must filter pledged cards first. */
export const assertImprovementCanLeave = (player: Pick<PlayerState, 'cardStates' | 'id'>, cardId: string): void => {
  if (isImprovementPledged(player, cardId)) {
    throw new Error(`Pledged improvement ${cardId} of player ${player.id} cannot leave play`)
  }
}
