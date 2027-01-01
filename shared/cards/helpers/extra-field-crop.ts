import type { FieldCrop } from '../../contract/field-crops'
import type { GameState, PlayerState } from '../../contract/types'
import { computeHarvestSelectionThreshold, registerHarvestCountModifier } from '../../actions/helpers/harvest-count-registry'
import { registerSelectionEffect } from '../../actions/helpers/selection-effect-registry'
import { positionKey } from '../../domain/farm'
import { fieldTopStack } from '../../domain/field'
import type { CardEffect } from '../card-effects'
import { getLogicalFields } from './card-field'
import { readCardExtraData } from './card-state'

export const harvestExtraFieldCrop = ({ cardId, crop, selectionEffect }: {
  cardId: string
  crop: FieldCrop
  selectionEffect: string
}): NonNullable<CardEffect['onStartHarvestFieldPhase']> => {
  registerSelectionEffect(selectionEffect, ({ state }) => ({
    type: 'leaf',
    actionId: 'special-effect',
    sourceCard: cardId,
    params: { kind: 'set-extra-data', key: 'selectedRound', value: state.round },
  }))
  registerHarvestCountModifier(cardId, ({ state, player, field, logicalField }) => {
    if (readCardExtraData<number>(player, cardId, 'selectedRound') !== state.round) return
    const selected = readCardExtraData<string[]>(player, cardId, 'selectedPositions') ?? []
    const selectedField = logicalField
      ? logicalField.slots.some(slot => selected.includes(positionKey(slot.tile)))
      : selected.includes(positionKey(field))
    if (!selectedField || fieldTopStack(field)?.kind !== crop) return
    return { delta: 1, sources: [cardId] }
  })

  const eligibleFields = (state: GameState, player: PlayerState) => getLogicalFields(player).flatMap(logicalField => {
    const slot = [...logicalField.slots].reverse().find(candidate => candidate.stack)
    if (!slot) return []
    const field = {
      row: logicalField.row,
      col: logicalField.col,
      stacks: logicalField.stacks.map(stack => ({ ...stack })),
    }
    const top = fieldTopStack(field)
    const { threshold } = computeHarvestSelectionThreshold(state, player, field, { sourceCard: cardId, baseThreshold: 2, logicalField })
    return top?.kind === crop && top.remaining >= threshold ? [{ logicalField, slot }] : []
  })

  return (state, player) => {
    const fields = eligibleFields(state, player)
    if (fields.length === 0) return
    return {
      type: 'leaf',
      actionId: 'selection',
      sourceCard: cardId,
      optional: true,
      actionContext: {
        selectionKind: 'farm-position',
        selectionEffect,
        maxSelections: fields.length,
        selectableTiles: fields.map(({ logicalField, slot }) => ({
          ...slot.tile,
          ...(logicalField.sourceCard
            ? { sourceCard: logicalField.sourceCard, groupKey: logicalField.groupKey, cardFieldSlot: slot.index }
            : {}),
        })),
      },
    }
  }
}
