import { getActionDefinition } from '../../actions/action-definition-lookup'
import { isActionDoableInFlowContext } from '../../actions/flow'
import { registerAdHocAction } from '../../actions/helpers/ad-hoc-action-registry'
import type { PersonUseReceipt } from '../../contract/person-use'
import { COLLECTABLE_RESOURCE_KEYS } from '../../contract/resource-keys'
import type { ActionFlow, PlayerState, Resource } from '../../contract/types'
import { findActionSpaceById } from '../../domain/space'
import { createEventQuery } from '../../events/query'
import { mergeResources } from '../../utils/resources'
import type { CardListenerContext } from '../card-listeners'
import type { CardImpl } from '../registry'
import { isAccumulationSpace } from './action-space-categories'
import { readCardExtraData } from './card-state'
import { givingSpaceId } from './event-provenance'
import { isJumpChainContains, jumpLeaf } from './jump-leaf'
import { createRepeatedCollectionLeaf, isSpaceUseCollection } from './partial-take'
import { payGainFlow } from './pay-gain-node'
import { evaluateWithReservedResources } from './reserved-resources'

type LinkedCollection = PersonUseReceipt & {
  round: number
  resources: Partial<Resource>
}

type RepeatStock = {
  spaceId: string
  retained: Partial<Resource>
  collected: Partial<Resource>
  replacedAfter?: number
}

const collectedFromSpace = ({ actionEvents, space, player }: CardListenerContext) => {
  let goods: Partial<Resource> = {}
  for (const event of createEventQuery(actionEvents ?? []).filter('resource.moved')) {
    if (event.reason !== 'collect' || givingSpaceId(event) !== space.id
      || event.to.kind !== 'player' || event.to.playerId !== player.id) continue
    goods = mergeResources(goods, event.resources)
  }
  return goods
}

const canRepeat = (context: CardListenerContext, cardId: string, collected: Partial<Resource>) =>
  evaluateWithReservedResources(context.state, context.player, { food: 1 }, (state, player) => {
    const current = findActionSpaceById(state, context.space.id)
    if (!current) return false
    const space = { ...current, resources: { ...current.resources, ...mergeResources(current.resources, collected) } }
    return isActionDoableInFlowContext({
      actionHooks: context.actionHooks,
      actionSpaceUse: { newPlacement: false },
      actionId: space.id,
      action: getActionDefinition(space.id) ?? space,
      state: { ...state, actionSpaces: state.actionSpaces.map(entry => entry.id === space.id ? space : entry) },
      player,
      space,
      sourceCard: cardId,
      actionContext: { viaCardJump: true, sourceCard: cardId, targetSpaceId: space.id },
      resolveAction: getActionDefinition,
    })
  })

export const sundayWorkerImpl = (cardId: string): CardImpl => {
  const setData = (key: string, value: unknown, silent?: true): ActionFlow => ({
    type: 'leaf', actionId: 'special-effect', sourceCard: cardId,
    params: { kind: 'set-extra-data', key, value, silent },
  })
  const repeatStock = (player: PlayerState) => readCardExtraData<RepeatStock>(player, cardId, 'repeatStock')
  const take = `card_${cardId}_take`
  registerAdHocAction({
    id: take,
    nameKey: 'actions.collect.name',
    descriptionKey: 'actions.collect.description',
    roundAvailable: 1,
    gainPerRound: {},
    canBeExecutedByPlayer: (_, player, context) => !!context?.space && repeatStock(player)?.spaceId === context.space.id,
    execute: ({ player, space, completedTransactionEvents }) => {
      const stock = repeatStock(player)
      if (stock?.spaceId !== space.id) return { type: 'fail', errorKey: 'log.collectNoSpace' }
      let retained = stock.retained
      if (stock.replacedAfter !== undefined) {
        for (const event of completedTransactionEvents ?? []) {
          if (event.seq <= stock.replacedAfter) continue
          if (event.type === 'resource.moved' && event.to.kind === 'actionSpace' && event.to.spaceId === space.id) {
            retained = mergeResources(retained, event.resources)
          }
          if (event.type === 'action.accumulated' && event.spaceId === space.id) {
            retained = mergeResources(retained, event.resources)
          }
        }
      }
      const resources: Partial<Resource> = {}
      for (const key of COLLECTABLE_RESOURCE_KEYS) {
        const available = space.resources[key] - (retained[key] ?? 0)
        const amount = stock.replacedAfter === undefined ? Math.min(stock.collected[key] ?? 0, available) : available
        if (amount > 0) resources[key] = amount
      }
      if (!Object.keys(resources).length) return { type: 'ok' }
      return {
        type: 'flow',
        flow: createRepeatedCollectionLeaf(cardId, space.id, resources),
      }
    },
  })

  return {
    listeners: [
      {
        id: cardId + '-repeat-collect',
        cardIds: [cardId],
        actions: ['collect'],
        phases: ['computeReplace'],
        handler: ({ player, space, actionContext }) => {
          if (repeatStock(player)?.spaceId !== space.id || !isSpaceUseCollection(actionContext)) return
          return { actionId: take, sourceCard: cardId }
        },
      },
      {
        id: cardId + '-repeat',
        cardIds: [cardId],
        actionSpaces: 'all',
        phases: ['after'],
        handler: context => {
          const { player, space, actionSpaceUse, state: { round } } = context
          if (round !== 7 && round !== 14) return
          if (readCardExtraData<number>(player, cardId, 'usedRound') === round) return
          if (!actionSpaceUse?.personUse || isJumpChainContains(context, cardId)) return

          const { personUse, newPlacement } = actionSpaceUse
          const collected = collectedFromSpace(context)
          const accumulation = isAccumulationSpace(space)
          if (!newPlacement && accumulation) {
            const value: LinkedCollection = { ...personUse, round, resources: collected }
            return { sourceCard: cardId, countCardUse: false, flow: setData('linkedCollection', value) }
          }
          const linked = readCardExtraData<LinkedCollection>(player, cardId, 'linkedCollection')
          const markUsed = setData('usedRound', round)
          if (linked?.round === round && linked.workerId === personUse.workerId
            && linked.placementOrdinal === personUse.placementOrdinal) {
            const gain = mergeResources(collected, linked.resources)
            if (!Object.keys(gain).length) return
            return {
              sourceCard: cardId,
              flow: payGainFlow({ cardId, cost: { food: 1 }, gain, followUp: [markUsed] }),
            }
          }

          if (accumulation && !context.actionEvents?.length) return
          if (!canRepeat(context, cardId, collected)) return

          const spaceId = space.id
          const followUp: ActionFlow[] = [markUsed]
          for (const [resource, amount] of Object.entries(collected)) {
            followUp.push({
              type: 'leaf', actionId: 'special-effect', sourceCard: cardId,
              params: { kind: 'add-resource-to-space', spaceId, resource, amount },
            })
          }
          const hasRetainedGoods = accumulation && COLLECTABLE_RESOURCE_KEYS.some(key => space.resources[key] > 0)
          if (hasRetainedGoods) {
            const last = context.actionEvents?.at(-1)
            const stock: RepeatStock = !Object.keys(collected).length && last && 'seq' in last
              ? { spaceId, retained: {}, collected, replacedAfter: last.seq }
              : { spaceId, retained: { ...space.resources }, collected }
            followUp.push(setData('repeatStock', stock, true))
          }
          followUp.push(jumpLeaf({ sourceCard: cardId, targetSpaceId: spaceId }))
          if (hasRetainedGoods) followUp.push(setData('repeatStock', undefined, true))
          return { sourceCard: cardId, flow: payGainFlow({ cardId, cost: { food: 1 }, followUp }) }
        },
      },
    ],
  }
}
