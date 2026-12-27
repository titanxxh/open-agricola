import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { FIELD_CROPS, type FieldCrop } from '../../contract/field-crops'
import type { ActionFlow } from '../../contract/types'
import { positionKey } from '../../domain/farm'
import { createEventQuery } from '../../events/query'
import type { CardListenerContext } from '../card-listeners'
import { getLogicalFields, type LogicalField } from '../helpers/card-field'

const CARD_ID = 'G141_CropRotator'

const rotate = (ctx: CardListenerContext, harvest: boolean) => {
  const { player, state } = ctx
  const fields = getLogicalFields(player)
  const removed = new Map<string, FieldCrop>()
  const record = (field: LogicalField | undefined, crop: FieldCrop) => {
    if (!field || field.stacks.some(stack => stack.kind === crop && stack.remaining > 0)) return
    removed.set(field.id + ':' + crop, crop)
  }
  if (harvest) {
    for (const entry of state.harvestReapSummary?.[player.id]?.harvestedCrops ?? []) {
      record(fields.find(field => field.kind === 'farmyard' ? positionKey(field) === positionKey(entry)
        : field.slots.some(slot => positionKey(slot.tile) === positionKey(entry))), entry.crop)
    }
  } else {
    for (const event of createEventQuery(ctx.actionEvents ?? []).filter('farm.cropRemoved')) {
      for (const { location, crop } of event.crops) {
        if (location.kind === 'field' && location.playerId === player.id) {
          record(fields.find(field => field.kind === 'farmyard' && positionKey(field) === positionKey(location)), crop)
        } else if (location.kind === 'card' && location.playerId === player.id) {
          record(fields.find(field => field.sourceCard === location.cardId), crop)
        }
      }
    }
  }
  const children = [...removed.values()].map((crop): ActionFlow => ({
    type: 'leaf', actionId: 'sow', optional: true, sourceCard: CARD_ID,
    actionContext: {
      allowedCrops: FIELD_CROPS.filter(other => other !== crop),
      minSelections: 1, maxSelections: 1, autoResolveSingleSelection: true, trueAction: false,
    },
  }))
  if (children.length) return { sourceCard: CARD_ID, flow: children.length === 1 ? children[0]! : { type: 'seq' as const, children } }
}

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (_, player) => {
      if (!getLogicalFields(player).some(field => field.stacks.some(stack => stack.remaining > 0))) return
      return {
        type: 'leaf', actionId: 'reap', sourceCard: CARD_ID, optional: true,
        actionContext: { fieldsOnly: true, trigger: { phase: 'private-field-phase' } },
      }
    },
  },
  listeners: [{
    id: CARD_ID + '-remove', cardIds: [CARD_ID], phases: ['after'], events: ['farm.cropRemoved'],
    handler: ctx => rotate(ctx, false),
  }, {
    id: CARD_ID + '-harvest', cardIds: [CARD_ID], phases: ['after'], actions: ['reap'],
    handler: ctx => {
      const trigger = ctx.extraData?.trigger as { phase?: string } | undefined
      if (trigger?.phase !== 'harvest' || ctx.actionEvents?.some(e => e.type === 'farm.cropRemoved')) return
      return rotate(ctx, true)
    },
  }],
} satisfies CardImpl

export const G141_CropRotator = defineOccupationCard({
  meta: {
    id: "G141_CropRotator",
    name: "Crop Rotator",
    deck: "G",
    number: 141,
    category: "CROP_PROVIDER",
    desc: ["You can immediately harvest all of your <FIELD>. Each time you remove the last Crop from a <FIELD> (including right now), you can immediately sow a different type of Crop."],
    cost: {},
    players: "3+",
    implemented: true,
  },
  impl: cardImpl,
})

export const G141_CropRotator_impl = G141_CropRotator.impl
