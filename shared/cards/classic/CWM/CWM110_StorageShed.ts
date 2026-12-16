import { readImprovementTypes } from '../../../actions/effects/improvement'
import { registerSelectionEffect } from '../../../actions/helpers/selection-effect-registry'
import type { CardListenerContext } from '../../card-listeners'
import type { ActionFlow } from '../../../contract/types'
import { canAccommodateAllAnimals } from '../../../domain/animal-zones'
import { parsePositionKey } from '../../../domain/farm'
import { defineMinorCard } from '../../card-source'
import { isCardFlagged } from '../../helpers/card-state'
import { gainLeaf } from '../../helpers/pay-gain-node'
import { listReturnableStableTiles, returnStableAtTile } from '../../helpers/stable-removal'
import type { CardImpl } from '../../registry'

const CARD_ID = 'CWM110_StorageShed'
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

const isMinorOnlyAction = (context: CardListenerContext): boolean => {
  const types = readImprovementTypes(context)
  return types.length === 1 && types[0] === 'minor'
}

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
      id: CARD_ID + '-before-minor-action',
      cardIds: [CARD_ID],
      actions: ['improvement'],
      phases: ['before'],
      mandatory: true,
      requiresTrueAction: true,
      handler: context => {
        if (!isMinorOnlyAction(context)) return
        return { flow: { type: 'seq', children: [setFlag(true), takeBuildingResource()] }, sourceCard: CARD_ID }
      },
    },
    {
      id: CARD_ID + '-minor-action-doable',
      cardIds: [CARD_ID],
      actions: ['improvement'],
      phases: ['isDoable'],
      requiresTrueAction: true,
      handler: context => {
        if (context.doable || context.actionContext?.skipBeforeTriggers === true) return
        if (!isMinorOnlyAction(context)) return
        return { doable: true }
      },
    },
    {
      id: CARD_ID + '-before-minor-payment',
      cardIds: [CARD_ID],
      actions: ['pay'],
      phases: ['before'],
      mandatory: true,
      requiresTrueAction: true,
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

export const CWM110_StorageShed = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: 'Storage Shed',
    deck: 'CWM',
    number: 110,
    cost: {},
    vp: 1,
    prerequisite: '1 stable',
    desc: [
      'Move 1 built <STABLE> to this card. You cannot build it again. Whenever you take a __Minor Improvement__ action, take 1 building resource of your choice from the general supply before paying, even if you use the action to build a major improvement.',
    ],
    artUrl: '/assets/classic/CWM/CWM110.png',
    implemented: true,
  },
  presentation: { counters: ['stable'] },
  impl: cardImpl,
})
