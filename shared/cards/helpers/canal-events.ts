import type { FarmOperationResult, FarmTilePosition } from '../../contract/types'
import { positionKey } from '../../domain/farmyard-geometry'
import type { CardListenerContext } from '../card-listeners'
import type { CardImpl } from '../registry'
import type { CardGain } from './card-gain'
import { getActionFarmOperations } from './farmyard-events'
import { gainLeaf } from './pay-gain-node'
import { isUsedThisRound, markUsedThisRoundLeaf } from './round-token'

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

export const firstCanalNextToReward = (cardId: string, neighborTiles: NeighborTiles, gain: CardGain): CardImpl => ({
  listeners: [{
    id: `${cardId}-after-canals`,
    cardIds: [cardId],
    phases: ['after'],
    actions: ['build-canals'],
    handler: context => {
      const { player, state } = context
      if (isUsedThisRound(state, player, cardId)) return
      if (!builtCanalNextTo(context, neighborTiles)) return
      return {
        sourceCard: cardId,
        flow: {
          type: 'seq',
          children: [markUsedThisRoundLeaf(state, cardId), gainLeaf(cardId, gain)],
        },
      }
    },
  }],
  reaches: [],
})
