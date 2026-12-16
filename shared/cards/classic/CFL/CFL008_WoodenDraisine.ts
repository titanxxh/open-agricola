import { registerAdHocAction } from '../../../actions/helpers/ad-hoc-action-registry'
import { COLLECTABLE_RESOURCE_KEYS, type CollectableResource } from '../../../contract/resource-keys'
import type { PersonUseReceipt } from '../../../contract/person-use'
import type { ActionFlow, ActionSpace, Resource } from '../../../contract/types'
import { findActionSpaceById } from '../../../domain/space'
import type { CardListenerContext } from '../../card-listeners'
import { defineMinorCard } from '../../card-source'
import { canUseLinkedSpace, createLinkedSpaceUseLeaf } from '../../helpers/linked-space-use'
import { createPartialTakeFromSpaceLeaf, isPartialTake } from '../../helpers/partial-take'
import { getAdjacentBoardActionSpaceIds, getBoardActionSpaceBoard } from '../../helpers/round-action-topology'

const CARD_ID = 'CFL008_WoodenDraisine'
const TAKE_GOODS = 'card_CFL008_WoodenDraisine_take'
type Goods = Partial<Pick<Resource, CollectableResource>>

const goodsCount = (space: ActionSpace) => COLLECTABLE_RESOURCE_KEYS.reduce((sum, good) => sum + space.resources[good], 0)
const accumulates = (space: ActionSpace) => Object.values(space.gainPerRound).some(amount => amount > 0)

function leaveOptions(space: ActionSpace) {
  const present = COLLECTABLE_RESOURCE_KEYS.filter(good => space.resources[good] > 0)
  return present.flatMap((first, index) => present.slice(index).flatMap(second => {
    if (first === second && space.resources[first] < 2) return []
    const retained: Goods = first === second ? { [first]: 2 } : { [first]: 1, [second]: 1 }
    return [{ value: `leave:${first}:${second}`, retained }]
  }))
}

function collectRemainder(space: ActionSpace, retained: Goods): ActionFlow {
  const resources: Goods = {}
  for (const good of COLLECTABLE_RESOURCE_KEYS) {
    const amount = space.resources[good] - (retained[good] ?? 0)
    if (amount > 0) resources[good] = amount
  }
  const take = createPartialTakeFromSpaceLeaf({ sourceCard: CARD_ID, targetSpaceId: space.id, resources })
  return {
    ...take,
    actionContext: {
      ...take.actionContext,
      sourceLocation: { kind: 'actionSpace', spaceId: space.id },
    },
  }
}

registerAdHocAction({
  id: TAKE_GOODS,
  nameKey: 'actions.collect.name',
  descriptionKey: 'actions.collect.description',
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: () => true,
  execute: ({ space }) => {
    const total = goodsCount(space)
    if (total < 2) return { type: 'fail', errorKey: 'log.collectNotEnough' }
    if (total === 2) return { type: 'ok' }
    const options = leaveOptions(space)
    if (options.length === 1) return { type: 'flow', flow: collectRemainder(space, options[0]!.retained) }
    return {
      type: 'request', promptKey: 'ui.cards.CFL008_WoodenDraisine.leaveTwo',
      request: {
        kind: 'choice',
        options: options.map(({ value, retained }) => ({
          value, labelKey: space.nameKey, labelRole: 'identity',
          effectPreview: { kind: 'resourceBundle', resources: retained },
        })),
      },
    }
  },
  resolveChoice: ({ space }, choice) => {
    const selected = leaveOptions(space).find(option => option.value === choice)
    if (!selected) return { type: 'fail', errorKey: 'log.collectNotEnough' }
    if (goodsCount(space) === 2) return { type: 'ok' }
    return { type: 'flow', flow: collectRemainder(space, selected.retained) }
  },
})

function secondSpaces(context: CardListenerContext, personUse: PersonUseReceipt) {
  const { state, space } = context
  const firstCount = goodsCount(space)
  if (!accumulates(space) || firstCount < 2) return []
  const board = getBoardActionSpaceBoard(state, space.id)
  return getAdjacentBoardActionSpaceIds(state, space.id).flatMap(id => {
    const target = findActionSpaceById(state, id)
    if (!target || getBoardActionSpaceBoard(state, id) !== board || !accumulates(target)) return []
    const count = goodsCount(target)
    if (count < 2 || firstCount + count <= 4) return []
    return canUseLinkedSpace(context, { sourceCard: CARD_ID, targetSpaceId: id, personUse }) ? [target] : []
  })
}

export const CFL008_WoodenDraisine = defineMinorCard({
  meta: {
    id: 'CFL008_WoodenDraisine',
    name: 'Wooden Draisine',
    deck: 'CFL',
    number: 8,
    cost: { wood: 2 },
    desc: [
      'You can use 2 orthogonally adjacent accumulation spaces on the same game board with 1 person by placing the person between the spaces. (Afterward, both spaces count as occupied.) You must leave 2 of the goods on each space.',
    ],
    implemented: true,
    artUrl: 'assets/classic/CFL/CFL008.png',
  },
  impl: {
    listeners: [
      {
        id: CARD_ID + '-place',
        cardIds: [CARD_ID],
        phases: ['computeReplace'],
        actionSpaces: 'all',
        requiresNewPlacement: true,
        handler: context => {
          const personUse = context.actionSpaceUse?.personUse
          if (!personUse) return
          const spaces = secondSpaces(context, personUse)
          if (!spaces.length) return
          const options = spaces.map((space): ActionFlow => {
            return {
              type: 'seq', optionId: space.id, choiceLabelKey: space.nameKey,
              children: [
                { type: 'leaf', actionId: context.space.id, expandFlow: true, actionContext: {
                  sourceCard: CARD_ID, targetSpaceId: context.space.id,
                  sourceLocation: { kind: 'actionSpace', spaceId: context.space.id },
                } },
                createLinkedSpaceUseLeaf({ sourceCard: CARD_ID, targetSpaceId: space.id, personUse }),
              ],
            }
          })
          return {
            decline: true, sourceCard: CARD_ID,
            alternativeFlow: options.length === 1 ? options[0]! : { type: 'xor', children: options },
          }
        },
      },
      {
        id: CARD_ID + '-leave-two',
        cardIds: [CARD_ID],
        actions: ['collect'],
        phases: ['computeReplace'],
        handler: ({ space, actionContext }) => {
          if (actionContext?.sourceCard === CARD_ID && actionContext.targetSpaceId === space.id && !isPartialTake(actionContext)) {
            return { actionId: TAKE_GOODS, sourceCard: CARD_ID }
          }
        },
      },
    ],
  },
})
