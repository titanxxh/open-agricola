import { defineOccupationCard } from '../card-source'
import { payLeaf } from '../helpers/pay-gain-node'
import { canStartAfterFee } from '../helpers/granted-action'
import type { CardImpl } from '../registry'

const CARD_ID = 'E088_MasterFencer'
const freeFencingLeaf = (max: number) => ({
  type: 'leaf' as const,
  actionId: 'fence',
  expandFlow: true,
  sourceCard: CARD_ID,
  actionContext: {
    trueAction: false,
    fencePolicy: {
      segmentBounds: { total: { min: 1, max } },
      costPolicy: { fence: { wood: 0 } },
      cancelPolicy: 'forbidCancel',
    },
  },
})

const BRANCHES = [{ wood: 2, fences: 3 }, { wood: 3, fences: 4 }]

const cardImpl = {
  effect: {
  id: CARD_ID,
  stageEligibility: { onRoundStart: (_state, player) => player.houseType === 'stone' },
  onRoundStart: (state, player, ctx) => {
    if (!ctx?.roundPreparation && (player.houseType !== 'stone')) return
    const options = BRANCHES
      .filter(({ wood, fences }) => canStartAfterFee({
        cardId: CARD_ID, fee: { wood }, actionId: 'fence', actionContext: freeFencingLeaf(fences).actionContext,
      }, state, player, ctx?.actionHooks))
      .map(({ wood, fences }) => ({
        type: 'seq' as const,
        children: [payLeaf({ cardId: CARD_ID, cost: { wood } }), freeFencingLeaf(fences)],
      }))
    if (options.length === 0) return
    return { type: 'xor', optional: true, children: options }
  },
},
  reaches: [] as readonly string[],
} satisfies CardImpl

export const E088_MasterFencer = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Master Fencer',
    deck: 'E',
    number: 88,
    category: 'FARM_PLANNER',
    desc: ['Once you live in a stone house, at the start of each round, you can pay 2 or 3 <WOOD> to build up to 3 or 4 <FENCE>, respectively.'],
    cost: {},
    players: '1+',
  },
  impl: cardImpl,
})

export const E088_MasterFencer_impl = E088_MasterFencer.impl
