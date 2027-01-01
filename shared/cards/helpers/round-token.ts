import type { ActionFlow, GameState, PlayerState } from '../../contract/types'
import { readCardExtraData } from './card-state'

const USED_ROUND = 'usedRound'

export const isUsedThisRound = (state: Pick<GameState, 'round'>, player: PlayerState, cardId: string): boolean =>
  readCardExtraData<number>(player, cardId, USED_ROUND) === state.round

export const markUsedThisRoundLeaf = (state: Pick<GameState, 'round'>, cardId: string): ActionFlow => ({
  type: 'leaf', actionId: 'special-effect', sourceCard: cardId,
  params: { kind: 'set-extra-data', key: USED_ROUND, value: state.round },
})
