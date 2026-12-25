import { createEventQuery } from '../../events/query'
import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { deriveVirtualTileCol, makeCardFieldImpl } from '../helpers/card-field'
import { gainLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'G069_GreenPepperPatch'

const base = makeCardFieldImpl(CARD_ID, { allowedCrops: ['vegetable'], capacity: 1 })
const cardImpl = {
  ...base,
  effect: {
    ...base.effect,
    id: CARD_ID,
    modifySowAmount: ({ crop, target }) =>
      crop === 'vegetable' && target.kind === 'card-field' && target.cardId === CARD_ID ? { delta: 1 } : undefined,
  },
  listeners: [...(base.listeners ?? []), {
    id: CARD_ID + '-sow', cardIds: [CARD_ID], actions: ['sow'], phases: ['after'], mandatory: true,
    handler: ({ actionEvents, player }) => {
      if (createEventQuery(actionEvents ?? []).filter('farm.sown').some(e => e.sows.some(({ crop, location }) =>
        crop === 'vegetable' && location.kind === 'field' && location.playerId === player.id
        && location.row === -1 && location.col === deriveVirtualTileCol(CARD_ID, 0))))
        return { sourceCard: CARD_ID, flow: gainLeaf(CARD_ID, { food: 1 }) }
    },
  }],
} satisfies CardImpl

export const G069_GreenPepperPatch = defineMinorCard({
  meta: {
    id: "G069_GreenPepperPatch",
    name: "Green Pepper Patch",
    deck: "G",
    number: 69,
    category: "CROP_PROVIDER",
    desc: ["This card is a <FIELD> that can only grow <VEGETABLE>. Each time you sow <VEGETABLE> in it, add 1 additional <VEGETABLE> and get 1 <FOOD>."],
    cost: { wood: 1 },
    isField: true,
    cardField: { allowedCrops: ['vegetable'], capacity: 1 },
    implemented: true,
  },
  presentation: { cardFields: true },
  impl: cardImpl,
})

export const G069_GreenPepperPatch_impl = G069_GreenPepperPatch.impl
