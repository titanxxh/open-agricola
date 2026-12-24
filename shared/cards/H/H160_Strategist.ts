import { defineOccupationCard } from '../card-source'
import { findActionSpaceById, spaceHasPlayer } from '../../domain/space'
import { gainLeaf } from '../helpers/pay-gain-node'
import { getRoundSpaceActionId } from '../helpers/round-action-topology'
import type { CardImpl } from '../registry'

const CARD_ID = 'H160_Strategist'

const ROUND_PAIRS = [[2, 5], [3, 6], [4, 7]] as const

const cardImpl = {
  effect: {
    id: CARD_ID,
    onAllWorkersPlaced: (state, player) => {
      const occupies = (round: number) => {
        const actionId = getRoundSpaceActionId(state, round)
        const space = actionId ? findActionSpaceById(state, actionId) : undefined
        return !!space && spaceHasPlayer(space, player.id)
      }
      if (!ROUND_PAIRS.some(([left, right]) => occupies(left) && occupies(right))) return
      return gainLeaf(CARD_ID, { grain: 2, food: 1 })
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H160_Strategist = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Strategist",
    deck: "H",
    number: 160,
    category: "CROP_PROVIDER",
    desc: ["At the end of each Work Phase, if you occupy both Round spaces 2 and 5, or 3 and 6, or 4 and 7, you get 2 <GRAIN> and 1 <FOOD> (at most once per Round)."],
    cost: {},
    players: "4+",
  },
  impl: cardImpl,
})

export const H160_Strategist_impl = H160_Strategist.impl
