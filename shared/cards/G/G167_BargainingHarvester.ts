import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { getReapedCropAmount } from '../../actions/helpers/reap-listener'
import { FIELD_CROPS } from '../../contract/field-crops'
import { animalKeysForState } from '../../contract/animals'
import { gainLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'G167_BargainingHarvester'

const cardImpl = {
  listeners: [{
    id: CARD_ID + '-produce', cardIds: [CARD_ID], actions: ['reap'], phases: ['after'], mandatory: true,
    handler: ctx => {
      const n = FIELD_CROPS.reduce((sum, crop) => sum + getReapedCropAmount(ctx, crop), 0)
      if (!n) return
      if (n < 4) return {
        sourceCard: CARD_ID, flow: gainLeaf(CARD_ID, n === 1 ? { food: 1 } : n === 2 ? { sheep: 1 } : { boar: 1 }),
      }
      return {
        sourceCard: CARD_ID,
        flow: { type: 'xor', children: animalKeysForState(ctx.state).map(key => gainLeaf(CARD_ID, { [key]: 1 })) },
      }
    },
  }],
} satisfies CardImpl

export const G167_BargainingHarvester = defineOccupationCard({
  meta: {
    id: "G167_BargainingHarvester",
    name: "Bargaining Harvester",
    deck: "G",
    number: 167,
    category: "LIVESTOCK_PROVIDER",
    desc: ["Each time you harvest exactly 1/2/3 Goods, you get 1 <FOOD>/<SHEEP>/<PIG>. Each time you harvest at least 4 Goods, you get 1 Animal of your choice."],
    cost: {},
    players: "4+",
    implemented: true,
  },
  impl: cardImpl,
})

export const G167_BargainingHarvester_impl = G167_BargainingHarvester.impl
