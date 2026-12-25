import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { payGainActionFlow } from '../helpers/pay-gain-node'
import { sumSelectedScoringReserve } from '../../domain/scoring-reserve'

const CARD_ID = 'G133_RiverPig'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onRoundStart: state => {
      if (state.round % 2 !== 1) return
      return { type: 'leaf', sourceCard: CARD_ID, actionId: 'special-effect',
        params: { kind: 'add-resource-to-space', spaceId: 'fishing', resource: 'wood', amount: 1 } }
    },
    onBeforeEndGame: (_, p) => {
      const available = p.resources.wood - (sumSelectedScoringReserve(p).wood ?? 0)
      const children = [3, 5].filter(wood => available >= wood).map(wood =>
        payGainActionFlow({ cardId: CARD_ID, cost: { wood }, gain: { score: wood === 3 ? 2 : 3 } }))
      if (children.length) return children.length === 1 ? { ...children[0]!, optional: true } : { type: 'xor', children, optional: true }
    },
  },
} satisfies CardImpl

export const G133_RiverPig = defineOccupationCard({
  meta: {
    id: "G133_RiverPig",
    name: "River Pig",
    deck: "G",
    number: 133,
    category: "POINTS_PROVIDER",
    desc: ["At the start of each odd-numbered Round, place 1 <WOOD> from the general supply on the __Fishing__ accumulation space. During scoring, you can pay 3 or 5 <WOOD> to get 2 or 3 <SCORE>, respectively."],
    cost: {},
    extraVp: true,
    players: "3+",
    implemented: true,
  },
  presentation: { counters: ['bonusVp'] },
  impl: cardImpl,
})

export const G133_RiverPig_impl = G133_RiverPig.impl
