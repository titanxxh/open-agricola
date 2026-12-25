import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { getAvailableStableSupplyCount } from '../../domain/supply-tokens'
import { gainLeaf, payLeaf } from '../helpers/pay-gain-node'
import { validateStableSelection } from '../../domain/farmyard'
import { getFarmyardTilePositions } from '../../domain/farm'
import { collectLockedFarmTileKeys } from '../card-effects'

const CARD_ID = 'F086_TurkeyBreeder'

const freeStable = { trueAction: false, max: 1, exactCost: { wood: 0, max: 1 } }

const cardImpl = {
  prerequisiteCheck: (p, s) => !!s && getAvailableStableSupplyCount(s, p) > 0
    && getFarmyardTilePositions(p).some(tile => validateStableSelection(p, [tile], collectLockedFarmTileKeys(p)).ok),
  effect: {
    id: CARD_ID,
    onBuy: () => ({
      type: 'seq', children: [
        { type: 'leaf', sourceCard: CARD_ID, actionId: 'fence', optional: true, actionContext: {
          trueAction: false, fencePolicy: { segmentBounds: { total: { min: 1, max: 4 } }, costPolicy: { fence: { wood: 0 } } },
        } },
        { type: 'leaf', sourceCard: CARD_ID, actionId: 'stables', actionContext: freeStable },
      ],
    }),
    beforeEndGameMandatory: true,
    onBeforeEndGame: (_s, p) => {
      const wood = Math.min(p.resources.wood, 4)
      return {
        type: 'seq', children: [
          ...(wood ? [payLeaf({ cardId: CARD_ID, cost: { wood } })] : []),
          ...(wood < 4 ? [gainLeaf(CARD_ID, { begging: 4 - wood })] : []),
        ],
      }
    },
  },
} satisfies CardImpl

export const F086_TurkeyBreeder = defineOccupationCard({
  meta: {
    id: "F086_TurkeyBreeder",
    name: "Turkey Breeder",
    deck: "F",
    number: 86,
    category: "FARM_PLANNER",
    desc: ["When you play this card, immediately build up to 4 <FENCE> and 1 <STABLE> at no cost. Immediately before scoring, you must pay 4 <WOOD> or take 1 Begging token per missing <WOOD>."],
    cost: {},
    players: "1+",
    implemented: true,
  },
  impl: cardImpl,
})

export const F086_TurkeyBreeder_impl = F086_TurkeyBreeder.impl
