import type {
  ActionAvailabilityContext,
  ActionDefinition,
  ActionExecutionResult,
  PlayerState,
  Resource,
} from '../../contract/types'
import { countCanalsLeftInSupply, validateCanalSelection } from '../../domain/canals'
import { commitFarmOperation } from '../../domain/farm-operations'
import { buildCanalFarmInteraction } from '../../domain/farmyard-interaction'
import { buildInternalPayChild } from '../helpers/pay-child'
import { PaymentSolver } from '../payment'

type CanalContext = Pick<ActionAvailabilityContext, 'state' | 'player'> & {
  actionContext?: Record<string, unknown>
  params?: Record<string, unknown>
}

const readActionContext = ({ actionContext, params }: CanalContext): Record<string, unknown> | undefined =>
  actionContext ?? params?.actionContext as Record<string, unknown> | undefined

const canalCost = (context: CanalContext, count: number): Partial<Resource> | null =>
  PaymentSolver.resolveUnitCostWithDelta({}, PaymentSolver.readExactCost(readActionContext(context)), undefined, count)

const canPay = (player: PlayerState, cost: Partial<Resource>, state: CanalContext['state']): boolean =>
  Object.keys(cost).length === 0 || PaymentSolver.canAffordTypedFlatCost(player, cost, undefined, state)

export const canalSelection = (context: CanalContext) => {
  const { state, player } = context
  let max = 0
  for (let count = 1; count <= countCanalsLeftInSupply(state.players); count += 1) {
    const cost = canalCost(context, count)
    if (!cost || !canPay(player, cost, state)) break
    max = count
  }
  return buildCanalFarmInteraction(player, max)
}

export const buildCanalsAction: ActionDefinition = {
  id: 'build-canals',
  nameKey: 'actions.build-canals.name',
  descriptionKey: 'actions.build-canals.description',
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: (state, player, context) =>
    canalSelection({ state, player, actionContext: context?.actionContext, params: context?.params }).maxSelections > 0,
  previewEffect: (context) => {
    const actionNameKey = 'actions.build-canals.name'
    if (context.previewMode === 'base') {
      const max = PaymentSolver.readExactCost(readActionContext(context))?.max
      return { kind: 'unitCost', unit: 'canal', actionNameKey, resourcesPaid: canalCost(context, 1) ?? {}, ...(max ? { max } : {}) }
    }
    return {
      kind: 'actionCosts',
      actionNameKey,
      options: Array.from({ length: canalSelection(context).maxSelections }, (_, index) => ({
        amount: index + 1,
        paymentOptions: [{ kind: 'payment' as const, resourcesPaid: canalCost(context, index + 1) ?? {} }],
      })),
    }
  },
  projectInteractionRequest: (context, request) => context.afterAnytime && request.kind === 'farm-select'
    ? { request: { ...request, farm: canalSelection(context) } } : { request },
  execute: (context): ActionExecutionResult => ({
    type: 'request',
    request: {
      kind: 'farm-select',
      farm: canalSelection(context),
      options: [{ value: 'confirm', labelKey: 'ui.interactionCanalConfirm' }],
    },
    promptKey: 'ui.interactionCanalSelect',
  }),
  resolveChoice: (ctx, choice, payload): ActionExecutionResult => {
    const { player, space, sourceCard, eventSink } = ctx
    const edges = (payload as { edges?: unknown } | undefined)?.edges
    if (choice !== 'confirm' || !Array.isArray(edges) || edges.some(edge => typeof edge !== 'string')) {
      return { type: 'fail', errorKey: 'INVALID_EDGE', recoverable: true }
    }
    const validation = validateCanalSelection(player, edges, canalSelection(ctx).maxSelections)
    if (!validation.ok) return { type: 'fail', errorKey: validation.code, recoverable: true }
    const cost = canalCost(ctx, edges.length) ?? {}
    const paymentId = crypto.randomUUID()
    const farmOperation = commitFarmOperation(player, { kind: 'canals', edges, sourceCardId: sourceCard }, eventSink)
    eventSink?.emit<'farm.canalsBuilt'>({
      type: 'farm.canalsBuilt',
      actorPlayerId: player.id,
      targetPlayerId: player.id,
      sourceActionId: space.id,
      ...(sourceCard ? { sourceCardId: sourceCard } : {}),
      paymentId,
      edges,
    })
    return {
      type: 'ok',
      farmOperations: [farmOperation],
      extraData: { builtCanals: edges },
      ...(Object.keys(cost).length > 0 ? {
        internalChildren: {
          beforeHostListeners: [buildInternalPayChild({ cost, paymentId, sourceCard, sourceActionId: space.id })],
        },
      } : {}),
    }
  },
}
