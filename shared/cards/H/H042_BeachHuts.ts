import { defineMinorCard } from '../card-source'
import type { ActionFlow } from '../../contract/types'
import type { CardImpl } from '../registry'
import { getAvailableStableSupplyCount } from '../../domain/supply-tokens'
import { BOARD_MARKERS_KEY, getBoardMarkers } from '../helpers/card-state'
import { gainLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'H042_BeachHuts'
const SPACES: [string, string] = ['fishing', 'reed-bank']

const cardImpl = {
  effect: {
    id: CARD_ID,
    getRuleContributions: player => ({
      reservedSupply: { stable: getBoardMarkers(player, CARD_ID).reduce((sum, { resources }) => sum + (resources.stable ?? 0), 0) },
    }),
  },
  listeners: [{
    id: CARD_ID + '-use', cardIds: [CARD_ID], actionSpaces: SPACES, phases: ['before'],
    handler: ({ state, player }) => {
      const stable = getBoardMarkers(player, CARD_ID)[0]?.resources.stable ?? 0
      const children: ActionFlow[] = []
      if (getAvailableStableSupplyCount(state, player) > 0) children.push({
        type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID, choiceLabelKey: 'cards.H042_BeachHuts.placeStable',
        params: {
          kind: 'set-extra-data', key: BOARD_MARKERS_KEY,
          value: [{ anchor: { kind: 'betweenSpaces', spaceIds: SPACES }, resources: { stable: stable + 1 } }],
        },
      })
      if (stable > 0) children.push(gainLeaf(CARD_ID, { food: stable, reed: stable }))
      return children.length ? { sourceCard: CARD_ID, flow: { type: 'xor', optional: true, children } } : undefined
    },
  }],
} satisfies CardImpl

export const H042_BeachHuts = defineMinorCard({
  meta: {
    id: "H042_BeachHuts",
    name: "Beach Huts",
    deck: "H",
    number: 42,
    category: "GOODS_PROVIDER",
    desc: ["Each time you use the __Fishing__ or __Reed Bank__ accumulation space, you can also either place 1 <STABLE> between them at no cost or get 1 <FOOD> and 1 <REED> per <STABLE> there."],
    cost: { wood: 1 },
    implemented: true,
  },
  presentation: { boardMarkers: true },
  impl: cardImpl,
})
