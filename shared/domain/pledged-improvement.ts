import type { ImprovementPledge, PlayerState } from '../contract/types'

export const getImprovementPledge = (
  player: Pick<PlayerState, 'cardStates'>,
  cardId: string,
): ImprovementPledge | undefined => {
  const pledge = player.cardStates?.[cardId]?.pledge
  return pledge && typeof pledge.sourceCardId === 'string' ? pledge : undefined
}

export const isImprovementPledged = (player: Pick<PlayerState, 'cardStates'>, cardId: string): boolean =>
  getImprovementPledge(player, cardId) !== undefined

type ImprovementOwner = Pick<PlayerState, 'cardStates' | 'mills'>

export const canImprovementLeave = (player: ImprovementOwner, cardId: string): boolean =>
  !isImprovementPledged(player, cardId) && !player.mills?.some(mill => mill.cardId === cardId)

export const assertImprovementCanLeave = (player: ImprovementOwner & Pick<PlayerState, 'id'>, cardId: string): void => {
  if (!canImprovementLeave(player, cardId)) {
    throw new Error(`Improvement ${cardId} of player ${player.id} cannot leave play`)
  }
}
