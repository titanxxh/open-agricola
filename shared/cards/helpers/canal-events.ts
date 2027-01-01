import type { FarmOperationResult, FarmTilePosition } from '../../contract/types'
import { positionKey } from '../../domain/farmyard-geometry'
import type { CardListenerContext } from '../card-listeners'
import type { CardImpl } from '../registry'
import type { CardGain } from './card-gain'
import { readCardExtraData } from './card-state'
import { getActionFarmOperations } from './farmyard-events'
import { gainLeaf } from './pay-gain-node'

type CanalContext = Pick<CardListenerContext, 'player' | 'result'>

export const getActionCanalOperations = ({ player, result }: CanalContext) =>
  (getActionFarmOperations({ result }) ?? []).flatMap(operation =>
    operation.kind === 'canals' && operation.playerId === player.id ? [operation] : [])

export const countCanalsBuilt = (context: CanalContext): number =>
  getActionCanalOperations(context).reduce((count, { edges }) => count + edges.length, 0)

type NeighborTiles = (farm: FarmOperationResult['after']) => readonly FarmTilePosition[]

const builtCanalNextTo = (context: CanalContext, neighborTiles: NeighborTiles): boolean =>
  getActionCanalOperations(context).some(({ positions, after }) => {
    const beside = new Set(positions.map(positionKey))
    return neighborTiles(after).some(tile => beside.has(positionKey(tile)))
  })

const USED_ROUND = 'usedRound'

export const firstCanalNextToReward = (cardId: string, neighborTiles: NeighborTiles, gain: CardGain): CardImpl => ({
  listeners: [{
    id: `${cardId}-after-canals`,
    cardIds: [cardId],
    phases: ['after'],
    actions: ['build-canals'],
    handler: context => {
      const { player, state } = context
      if (readCardExtraData<number>(player, cardId, USED_ROUND) === state.round) return
      if (!builtCanalNextTo(context, neighborTiles)) return
      return {
        sourceCard: cardId,
        flow: {
          type: 'seq',
          children: [
            {
              type: 'leaf', actionId: 'special-effect', sourceCard: cardId,
              params: { kind: 'set-extra-data', key: USED_ROUND, value: state.round },
            },
            gainLeaf(cardId, gain),
          ],
        },
      }
    },
  }],
  reaches: [],
})
