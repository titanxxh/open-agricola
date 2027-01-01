import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import type { CardListenerContext } from '../card-listeners'
import { CROPS, type Crop } from '../../contract/field-crops'
import type { PlayerState } from '../../contract/types'
import { registerSelectionEffect } from '../../actions/helpers/selection-effect-registry'
import { positionKey } from '../../domain/farm'
import { createEventQuery } from '../../events/query'
import { getFarmyardFields, getLogicalFields, mutateLogicalFields } from '../helpers/card-field'
import { getStoredResource, takeStoredResource } from '../helpers/card-storage'

const CARD_ID = 'F073_Bathroom'
const ADD_CROP = `${CARD_ID}-add-crop`
type SownCrops = Record<string, Crop>

const cropSlot = (player: PlayerState, key: string, crop: Crop) => getLogicalFields(player)
  .flatMap(field => field.slots.map(slot => ({ field, slot })))
  .find(({ slot }) => positionKey(slot.tile) === key && slot.layers.some(layer => layer.kind === crop))

registerSelectionEffect(ADD_CROP, ({ state, player, positions, actionContext, eventSink }) => {
  const crop = (actionContext?.sownCrops as SownCrops | undefined)?.[positions[0]!]
  const target = crop && cropSlot(player, positions[0]!, crop)
  if (!target || takeStoredResource(player, CARD_ID, crop, 1) < 1) return
  const mutations = mutateLogicalFields(state, player, { sourceCard: CARD_ID, eventSink })
  const slot = { fieldId: target.field.id, slot: target.slot.index }
  if (target.slot.stack?.kind === crop) mutations.grow(slot, 1)
  else mutations.insertBottom(slot, crop, 1)
})

const matchingSownCrops = ({ ownActionEvents, actionEvents, player }: CardListenerContext): SownCrops =>
  Object.fromEntries(createEventQuery(ownActionEvents ?? actionEvents ?? []).filter('farm.sown')
    .flatMap(event => event.sows).flatMap(({ location, crop }) => {
      const stored = CROPS.find(kind => kind === crop && getStoredResource(player, CARD_ID, kind) > 0)
      return stored && location.kind === 'field' && location.playerId === player.id && cropSlot(player, positionKey(location), stored)
        ? [[positionKey(location), stored]] : []
    }))

const cardImpl = {
  prerequisiteCheck: player => getFarmyardFields(player).length > 0,
  listeners: [
    {
      id: `${CARD_ID}-store`, cardIds: [CARD_ID], actions: ['exchange', 'bake-bread'], phases: ['after'], mandatory: true,
      handler: ctx => {
        const eaten = createEventQuery(ctx.ownActionEvents ?? ctx.actionEvents ?? []).filter('resource.exchanged', event =>
          event.paidFrom.kind === 'player' && event.paidFrom.playerId === ctx.player.id && (event.gained.food ?? 0) > 0)
        const crops = Object.fromEntries(CROPS
          .map(crop => [crop, eaten.reduce((sum, event) => sum + (event.paid[crop] ?? 0), 0)] as const)
          .filter(([, count]) => count > 0))
        if (Object.keys(crops).length > 0) return {
          sourceCard: CARD_ID, flow: { type: 'leaf', actionId: 'store-on-card', sourceCard: CARD_ID, params: crops },
        }
      },
    },
    {
      id: `${CARD_ID}-sow`, cardIds: [CARD_ID], actions: ['sow'], phases: ['immediatelyAfter'],
      handler: ctx => {
        const sownCrops = matchingSownCrops(ctx)
        const selectableTiles = Object.entries(sownCrops).flatMap(([key, crop]) => {
          const target = cropSlot(ctx.player, key, crop)
          if (!target) return []
          const { field, slot } = target
          return [{ ...slot.tile, ...(field.sourceCard ? { sourceCard: field.sourceCard, groupKey: field.groupKey, cardFieldSlot: slot.index } : {}) }]
        })
        if (selectableTiles.length) return { sourceCard: CARD_ID, flow: {
          type: 'leaf', actionId: 'selection', optional: true, sourceCard: CARD_ID,
          actionContext: { selectionKind: 'farm-position', selectionEffect: ADD_CROP, minSelections: 1, maxSelections: 1, selectableTiles, sownCrops },
        } }
      },
    },
  ],
} satisfies CardImpl

export const F073_Bathroom = defineMinorCard({
  meta: {
    id: "F073_Bathroom",
    name: "Bathroom",
    deck: "F",
    number: 73,
    category: "CROP_PROVIDER",
    desc: ["Place Crops that you turn into <FOOD> on this card. Each time you sow, you can add 1 matching Crop from this card to the <FIELD>. During scoring, disregard any Crops on this card."],
    cost: {},
    prerequisite: "1 Field tile",
    implemented: true,
  },
  presentation: { counters: ['grain', 'vegetable', 'fruit'] },
  impl: cardImpl,
})
