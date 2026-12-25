import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import type { CardListenerContext } from '../card-listeners'
import type { FarmTilePosition, PlayerState } from '../../contract/types'
import { registerSelectionEffect } from '../../actions/helpers/selection-effect-registry'
import { parsePositionKey, positionKey } from '../../domain/farm'
import { createEventQuery } from '../../events/query'
import { getLogicalFields, mutateLogicalFields } from '../helpers/card-field'
import { getStoredResource, takeStoredResource } from '../helpers/card-storage'

const CARD_ID = 'F073_Bathroom'
const ADD_CROP = `${CARD_ID}-add-crop`
const CROPS = ['grain', 'vegetable'] as const

const matchingCrop = (player: PlayerState, tile: FarmTilePosition) => {
  const slot = getLogicalFields(player).flatMap(field => field.slots).find(entry => positionKey(entry.tile) === positionKey(tile))
  return CROPS.find(crop => slot?.stack?.kind === crop && getStoredResource(player, CARD_ID, crop) > 0)
}

registerSelectionEffect(ADD_CROP, ({ state, player, positions, eventSink }) => {
  const tile = parsePositionKey(positions[0]!)
  const crop = tile && matchingCrop(player, tile)
  if (!crop) return
  takeStoredResource(player, CARD_ID, crop, 1)
  const grown = mutateLogicalFields(state, player, { sourceCard: CARD_ID, eventSink }).grow(tile, 1)
  return grown.ok ? grown.flow : undefined
})

const sownTiles = (ctx: CardListenerContext) => {
  const sown = new Set(createEventQuery(ctx.ownActionEvents ?? ctx.actionEvents ?? []).filter('farm.sown')
    .flatMap(event => event.sows).flatMap(({ location }) =>
      location.kind === 'field' && location.playerId === ctx.player.id ? [positionKey(location)] : []))
  return getLogicalFields(ctx.player).flatMap(field => field.slots
    .filter(slot => sown.has(positionKey(slot.tile)) && matchingCrop(ctx.player, slot.tile))
    .map(slot => ({
      ...slot.tile,
      ...(field.sourceCard ? { sourceCard: field.sourceCard, groupKey: field.groupKey, cardFieldSlot: slot.index } : {}),
    })))
}

const cardImpl = {
  listeners: [
    {
      id: `${CARD_ID}-store`, cardIds: [CARD_ID], actions: ['exchange', 'bake-bread'], phases: ['after'], mandatory: true,
      handler: ctx => {
        const eaten = createEventQuery(ctx.ownActionEvents ?? ctx.actionEvents ?? []).filter('resource.exchanged', event =>
          event.paidFrom.kind === 'player' && event.paidFrom.playerId === ctx.player.id && (event.gained.food ?? 0) > 0)
        const [grain, vegetable] = CROPS.map(crop => eaten.reduce((sum, event) => sum + (event.paid[crop] ?? 0), 0))
        if (grain || vegetable) return {
          sourceCard: CARD_ID, flow: { type: 'leaf', actionId: 'store-on-card', sourceCard: CARD_ID, params: { grain, vegetable } },
        }
      },
    },
    {
      id: `${CARD_ID}-sow`, cardIds: [CARD_ID], actions: ['sow'], phases: ['immediatelyAfter'],
      handler: ctx => {
        const selectableTiles = sownTiles(ctx)
        if (selectableTiles.length) return { sourceCard: CARD_ID, flow: {
          type: 'leaf', actionId: 'selection', optional: true, sourceCard: CARD_ID,
          actionContext: { selectionKind: 'farm-position', selectionEffect: ADD_CROP, minSelections: 1, maxSelections: 1, selectableTiles },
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
  presentation: { counters: ['grain', 'vegetable'] },
  impl: cardImpl,
})
