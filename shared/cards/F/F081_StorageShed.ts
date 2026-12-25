import { isActionDoableInFlowContext } from '../../actions/flow'
import { getActionDefinition } from '../../actions/index'
import { evaluateWithGrantedResources } from '../helpers/reserved-resources'
import { improvementExactCost } from '../../actions/helpers/improvement-helpers'
import { improvementAction, readAllowedPurchases, readImprovementTypes } from '../../actions/effects/improvement'
import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { registerSelectionEffect } from '../../actions/helpers/selection-effect-registry'
import type { ActionFlow, PaymentResourceMap } from '../../contract/types'
import { canAccommodateAllAnimals } from '../../domain/animal-zones'
import { parsePositionKey } from '../../domain/farm'
import { isCardFlagged } from '../helpers/card-state'
import { gainLeaf } from '../helpers/pay-gain-node'
import { listReturnableStableTiles, returnStableAtTile } from '../helpers/stable-removal'

const CARD_ID = 'F081_StorageShed'

const SELECT_STABLE = CARD_ID + '-stable'
const BUILDING_RESOURCES = ['wood', 'clay', 'reed', 'stone'] as const

const setFlag = (flag: boolean): ActionFlow => ({
  type: 'leaf',
  actionId: 'special-effect',
  sourceCard: CARD_ID,
  params: { kind: 'set-flag', flag },
})

const takeBuildingResource = (): ActionFlow => ({
  type: 'xor',
  children: BUILDING_RESOURCES.map(resource => gainLeaf(CARD_ID, { [resource]: 1 })),
})

registerSelectionEffect(SELECT_STABLE, ({ state, player, positions }) => {
  const tile = parsePositionKey(positions[0] ?? '')
  if (!tile || !returnStableAtTile(player, tile)) return
  const stored: ActionFlow = {
    type: 'leaf',
    actionId: 'special-effect',
    sourceCard: CARD_ID,
    params: { kind: 'set-counter', key: 'stable', value: 1 },
  }
  if (canAccommodateAllAnimals(state, player, [])) return stored
  return { type: 'seq', children: [stored, { type: 'leaf', actionId: 'reorganize', sourceCard: CARD_ID }] }
})

const cardImpl = {
  prerequisiteCheck: player => listReturnableStableTiles(player).length > 0,
  effect: {
    id: CARD_ID,
    onBuy: (_state, player) => ({
      type: 'leaf',
      actionId: 'selection',
      sourceCard: CARD_ID,
      actionContext: {
        selectionKind: 'farm-position',
        selectionEffect: SELECT_STABLE,
        minSelections: 1,
        maxSelections: 1,
        selectableTiles: listReturnableStableTiles(player),
      },
    }),
    getRuleContributions: player => ({
      reservedSupply: { stable: player.cardStates[CARD_ID]?.counters?.stable ?? 0 },
    }),
  },
  listeners: [
    {
      id: CARD_ID + '-enable', cardIds: [CARD_ID], actions: ['improvement'], phases: ['computeReplace'],
      handler: ctx => {
        const types = readImprovementTypes(ctx)
        if (ctx.actionContext?.checkedReplaceAction || !types.includes('minor')) return
        const allowed = readAllowedPurchases(ctx.params)
        const minimum = ctx.actionContext?.minimumResourcesPaid as PaymentResourceMap | undefined
        const exactCost = improvementExactCost(ctx)
        const actionContext = {
          checkedReplaceAction: true,
          trueAction: ctx.trueAction,
          purchaseActionCardId: ctx.actionContext?.purchaseActionCardId ?? ctx.sourceCard ?? ctx.space.id,
          ...(minimum && { minimumResourcesPaid: { ...minimum } }),
          ...(exactCost && { exactCost: { ...exactCost } }),
        }
        const canPurchase = (id: string, grant: PaymentResourceMap) =>
          evaluateWithGrantedResources(ctx.state, ctx.player, grant, (state, player) => isActionDoableInFlowContext({
            state, player, actionHooks: ctx.actionHooks, space: ctx.space, sourceCard: ctx.sourceCard ?? CARD_ID,
            action: improvementAction, actionId: improvementAction.id, resolveAction: getActionDefinition,
            actionContext, params: { types, allowedPurchases: [id] },
          }))
        const candidates = ctx.player.minorHand.filter(id => (!allowed || allowed.includes(id)) && !canPurchase(id, {}))
        if (!candidates.length) return
        const choices = BUILDING_RESOURCES.flatMap(key => {
          const allowedPurchases = candidates.filter(id => canPurchase(id, { [key]: 1 }))
          if (!allowedPurchases.length) return []
          return [{
            type: 'seq' as const, children: [
              gainLeaf(CARD_ID, { [key]: 1 }), setFlag(true),
              {
                type: 'leaf' as const, actionId: 'improvement', sourceCard: ctx.sourceCard ?? CARD_ID,
                params: { types, allowedPurchases }, actionContext,
              },
            ],
          }]
        })
        if (choices.length) return { sourceCard: CARD_ID, decline: true, alternativeFlow:
          choices.length === 1 ? choices[0]! : { type: 'xor', children: choices } }
      },
    },
    {
      id: CARD_ID + '-before-minor-payment',
      cardIds: [CARD_ID],
      actions: ['pay'],
      phases: ['before'],
      mandatory: true,
      handler: ({ actionContext, player }) => {
        const kind = actionContext?.improvementKind
        if (kind !== 'major' && kind !== 'minor') return
        if (isCardFlagged(player, CARD_ID)) return { flow: setFlag(false), sourceCard: CARD_ID }
        if (kind !== 'minor') return
        return { flow: takeBuildingResource(), sourceCard: CARD_ID }
      },
    },
  ],
} satisfies CardImpl

export const F081_StorageShed = defineMinorCard({
  meta: {
    id: "F081_StorageShed",
    name: "Storage Shed",
    deck: "F",
    number: 81,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Place 1 <STABLE> from your Farmyard on this card, irretrievably. Each time before you play a Minor Improvement, you get 1 Building Resource of your choice."],
    cost: {},
    vp: 1,
    prerequisite: "1 Stable",
    implemented: true,
  },
  presentation: { counters: ['stable'] },
  impl: cardImpl,
})

export const F081_StorageShed_impl = F081_StorageShed.impl
