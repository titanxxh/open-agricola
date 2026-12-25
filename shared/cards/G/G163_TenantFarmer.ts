import { defineOccupationCard } from '../card-source'
import type { GameState, PlayerState } from '../../contract/types'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'G163_TenantFarmer'
const hasLeastFood = (state: GameState, player: PlayerState) =>
  state.players.every(other => other.resources.food >= player.resources.food)

const cardImpl = {
  effect: {
    id: CARD_ID,
    stageEligibility: { onRoundStart: hasLeastFood },
    onRoundStart: (state, player, ctx) => {
      if (!ctx?.roundPreparation && !hasLeastFood(state, player)) return
      return gainLeaf(CARD_ID, { wood: 1 })
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G163_TenantFarmer = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Tenant Farmer",
    deck: "G",
    number: 163,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["At the start of each Round, if no other player has less <FOOD> than you, you get 1 <WOOD>."],
    cost: {},
    players: "4+",
  },
  impl: cardImpl,
})

export const G163_TenantFarmer_impl = G163_TenantFarmer.impl
