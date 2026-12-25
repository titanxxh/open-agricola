import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import type { PlayerState } from '../../contract/types'
import { registerAdHocAction } from '../../actions/helpers/ad-hoc-action-registry'
import { computeHarvestCount, registerHarvestCountModifier } from '../../actions/helpers/harvest-count-registry'
import { registerSelectionEffect, registerSelectionValidator } from '../../actions/helpers/selection-effect-registry'
import { positionKey } from '../../domain/farm'
import { getLogicalFields, mutateLogicalFields, type LogicalFieldTarget } from '../helpers/card-field'
import { readCardExtraData, writeCardExtraData } from '../helpers/card-state'
import { gainLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'G079_Meteorite'
const PLACE = `${CARD_ID}-place`
const SPEND = 'card_G079_Meteorite_spend'

const emptyFields = (player: PlayerState) => getLogicalFields(player).filter(field => !field.stacks.length)
const tileOf = (field: ReturnType<typeof getLogicalFields>[number]) =>
  field.kind === 'card'
    ? { row: field.row, col: field.col, sourceCard: field.sourceCard, groupKey: field.groupKey, cardFieldSlot: 0 }
    : { row: field.row, col: field.col }

const landed = (player: PlayerState) => {
  const target = readCardExtraData<LogicalFieldTarget>(player, CARD_ID, 'landed')
  const field = target && getLogicalFields(player).find(({ id }) => id === target.fieldId)
  return field?.slots[target?.slot ?? 0]?.stack?.kind === 'stone' ? target : undefined
}

registerSelectionValidator(PLACE, ({ player, positions }) => {
  const allowed = new Set(emptyFields(player).map(positionKey))
  if (positions.length !== 1 || !allowed.has(positions[0]!)) return 'log.actionNotAvailable'
})
registerSelectionEffect(PLACE, ({ state, player, positions, eventSink }) => {
  const field = emptyFields(player).find(entry => positionKey(entry) === positions[0])!
  const target = { fieldId: field.id, slot: Math.max(0, field.slots.length - 1) }
  mutateLogicalFields(state, player, { sourceCard: CARD_ID, eventSink, allowNonSowCrop: true }).place(target, 'stone', 1)
  writeCardExtraData(player, CARD_ID, 'landed', target)
})

registerHarvestCountModifier(CARD_ID, ({ state, player, field, logicalField }) => {
  if (!logicalField || landed(player)?.fieldId !== logicalField.id) return
  const otherSlots = logicalField.slots.filter(slot => slot.stack).length - 1
  const otherGoods = logicalField.stacks.reduce((sum, stack) => sum + stack.remaining, 0) - 1
  const withoutStone = { ...player, cardStates: { ...player.cardStates, [CARD_ID]: {} } }
  const wanted = computeHarvestCount(state, withoutStone, field, { baseCount: otherSlots, logicalField })
  if (wanted.count === otherSlots && otherGoods > otherSlots) return { delta: -1, sources: [CARD_ID] }
  return {
    override: Math.min(wanted.count, otherGoods), sources: [...wanted.sources, CARD_ID],
    ...(wanted.count > otherSlots ? { scope: 'field' as const } : {}),
  }
})

registerAdHocAction({
  id: SPEND,
  nameKey: `cards.${CARD_ID}.name`,
  descriptionKey: `cards.${CARD_ID}.name`,
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: (_state, player) => landed(player) !== undefined,
  execute: ({ state, player, eventSink }) => {
    const target = landed(player)
    if (!target) return { type: 'fail', errorKey: 'log.actionFail' }
    mutateLogicalFields(state, player, { sourceCard: CARD_ID, eventSink }).remove(target, 1)
    writeCardExtraData(player, CARD_ID, 'landed', undefined)
    return { type: 'flow', flow: gainLeaf(CARD_ID, { stone: 1 }) }
  },
})

const cardImpl = {
  prerequisiteCheck: player => emptyFields(player).length > 0,
  effect: {
    id: CARD_ID,
    onBuy: (_state, player) => {
      const selectableTiles = emptyFields(player).map(tileOf)
      if (!selectableTiles.length) return
      return {
        type: 'leaf', actionId: 'selection', sourceCard: CARD_ID,
        actionContext: { selectionKind: 'farm-position', selectionEffect: PLACE, minSelections: 1, maxSelections: 1, selectableTiles },
      }
    },
    computeBonusScore: (_state, player) => landed(player) ? 1 : 0,
  },
  listeners: [{
    id: `${CARD_ID}-spend`, cardIds: [CARD_ID], actions: ['anytime'], phases: ['anytime'],
    handler: ({ player }) => landed(player)
      ? { sourceCard: CARD_ID, labelKey: `cards.${CARD_ID}.name`, flow: { type: 'leaf', actionId: SPEND, sourceCard: CARD_ID } }
      : undefined,
  }],
} satisfies CardImpl

export const G079_Meteorite = defineMinorCard({
  meta: {
    id: "G079_Meteorite",
    name: "Meteorite",
    deck: "G",
    number: 79,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Place 1 <STONE> from the general supply in an empty <FIELD>, which is no longer empty. You can spend the <STONE> at any time. During scoring, you get 1 <SCORE> if it remains."],
    cost: {},
    extraVp: true,
    prerequisite: "1 empty Field",
    implemented: true,
  },
  impl: cardImpl,
})
