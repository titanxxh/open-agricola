import { defineOccupationCard } from '../card-source'

import { gainLeaf } from '../helpers/pay-gain-node'
import type { ActionFlow } from '../../contract/types'
import type { CardImpl } from '../registry'
import { getRoundActionSlot } from '../helpers/round-action-topology'

const CARD_ID = 'C156_HoofCaregiver'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (state, _player): ActionFlow | undefined => {
      if (getRoundActionSlot(state, 'cattle-market') === null) return undefined
      const cattleMarket = state.actionSpaces.find((s) => s.id === 'cattle-market')
      if (!cattleMarket) return undefined
      const n = (cattleMarket.resources.cattle ?? 0) + 1
      return {
        type: 'seq',
        children: [
          {
            type: 'leaf',
            actionId: 'special-effect',
            sourceCard: CARD_ID,
            params: { kind: 'add-resource-to-space', spaceId: 'cattle-market', resource: 'cattle', amount: 1 },
          },
          gainLeaf(CARD_ID, { grain: n, food: n }),
        ],
      }
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const C156_HoofCaregiver = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Hoof Caregiver',
    deck: 'C',
    number: 156,
    category: 'GOODS_PROVIDER',
    desc: ['Immediately add 1 <CATTLE> from the general supply to the __Cattle Market__ accumulation space. Afterward, for each <CATTLE> on __Cattle Market__, you get 1 <GRAIN> plus 1 <FOOD>.'],
    cost: {},
    players: '4+',
  },
  impl: cardImpl,
})

export const C156_HoofCaregiver_impl = C156_HoofCaregiver.impl
