import { defineOccupationCard } from '../card-source'
import { harvestExtraFieldCrop } from '../helpers/extra-field-crop'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'A112_ScytheWorker'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: () => gainLeaf(CARD_ID, { grain: 1 }),
    onStartHarvestFieldPhase: harvestExtraFieldCrop({ cardId: CARD_ID, crop: 'grain', selectionEffect: 'a112-scythe-worker-selected-round' }),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const A112_ScytheWorker = defineOccupationCard({
  presentation: { stack: true },
  meta: {
    id: CARD_ID,
    name: "Scythe Worker",
    deck: "A",
    number: 112,
    category: "CROP_PROVIDER",
    desc: ["When you play this card, you immediately get 1 <GRAIN>. In the field phase of each harvest, you can harvest 1 additional <GRAIN> from each of your <GRAIN> <FIELD>."],
    cost: {},
    players: "1+",
  },
  impl: cardImpl,
})

export const A112_ScytheWorker_impl = A112_ScytheWorker.impl
