import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import type { PlayerState } from '../../contract/types'
import { registerAdHocAction } from '../../actions/helpers/ad-hoc-action-registry'
import { getLogicalFields, mutateLogicalFields } from '../helpers/card-field'
import { gainLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'H067_Clapper'
const GROW = 'card_H067_Clapper_grow'
const grainFields = (player: PlayerState) => getLogicalFields(player).flatMap(field => {
  const top = [...field.slots].reverse().find(({ stack }) => stack?.kind === 'grain')
  const slot = top ?? field.slots.find(({ layers }) => layers.some(({ kind }) => kind === 'grain'))
  return slot ? [{ target: { fieldId: field.id, slot: slot.index }, covered: !top }] : []
})

registerAdHocAction({
  id: GROW,
  nameKey: `cards.${CARD_ID}.name`,
  descriptionKey: `cards.${CARD_ID}.name`,
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: (_state, player) => grainFields(player).length > 0,
  execute: ({ state, player, eventSink }) => {
    const mutations = mutateLogicalFields(state, player, { sourceCard: CARD_ID, eventSink })
    for (const { target, covered } of grainFields(player)) {
      if (covered) mutations.insertBottom(target, 'grain', 1)
      else mutations.grow(target, 1)
    }
    return { type: 'ok' }
  },
})

const cardImpl = {
  effect: { id: CARD_ID, onBuy: () => gainLeaf(CARD_ID, { grain: 1 }) },
  listeners: [{
    id: CARD_ID, cardIds: [CARD_ID], actionSpaces: ['wish-children', 'urgent-wish-children'], phases: ['before'],
    handler: ({ player }) => grainFields(player).length
      ? { sourceCard: CARD_ID, flow: { type: 'leaf', actionId: GROW, sourceCard: CARD_ID } } : undefined,
  }],
} satisfies CardImpl

export const H067_Clapper = defineMinorCard({
  meta: {
    id: "H067_Clapper",
    name: "Clapper",
    deck: "H",
    number: 67,
    category: "CROP_PROVIDER",
    desc: ["You immediately get 1 <GRAIN>. Each time you use a __Wish for Children__ action space, add 1 additional <GRAIN> from the general supply to each of your <GRAIN> <FIELD>."],
    cost: { wood: 1 },
    implemented: true,
  },
  impl: cardImpl,
})
