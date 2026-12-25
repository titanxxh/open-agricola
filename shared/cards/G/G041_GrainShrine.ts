import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { gainLeaf } from '../helpers/pay-gain-node'
import { getLogicalFields } from '../helpers/card-field'
import type { ActionFlow } from '../../contract/types'

const CARD_ID = 'G041_GrainShrine'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onRoundEnd: (state, p) => {
      if (state.round !== 8 && state.round !== 10) return
      const sheep = getLogicalFields(p).filter(f => f.stacks.some(s => s.kind === 'grain' && s.remaining > 0)).length
      const children: ActionFlow[] = sheep ? [gainLeaf(CARD_ID, { sheep })] : []
      const trades = Array.from({ length: Math.min(p.resources.grain, 3) }, (_, i): ActionFlow => ({
        type: 'leaf', actionId: 'exchange', sourceCard: CARD_ID,
        actionContext: { directTrade: { from: { grain: i + 1 }, to: { wood: (i + 1) * 2 }, sourceId: CARD_ID } },
      }))
      if (trades.length === 1) children.push({ ...trades[0]!, optional: true })
      if (trades.length > 1) children.push({ type: 'xor', optional: true, children: trades })
      if (children.length) return { type: 'seq', children }
    },
  },
} satisfies CardImpl

export const G041_GrainShrine = defineMinorCard({
  meta: {
    id: "G041_GrainShrine",
    name: "Grain Shrine",
    deck: "G",
    number: 41,
    category: "GOODS_PROVIDER",
    desc: ["At the end of Rounds 8 and 10, you get 1 <SHEEP> for each <GRAIN> <FIELD> that you have, and you can exchange up to 3 <GRAIN> in your supply for 2 <WOOD> each."],
    cost: { wood: 1, clay: 1, stone: 1 },
    vp: 2,
    implemented: true,
  },
  impl: cardImpl,
})

export const G041_GrainShrine_impl = G041_GrainShrine.impl
