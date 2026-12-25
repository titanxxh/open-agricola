import { defineOccupationCard } from '../card-source'
import type { GameState, PlayerState } from '../../contract/types'
import type { RoundPreparationContext } from '../../contract/card-effect-hooks'
import type { CardListenerRegistration } from '../card-listeners'
import { constructUnitDiscountTrade } from '../helpers/construct-cost'
import type { CardImpl } from '../registry'

const CARD_ID = 'F087_Heiress'
const ROOM_BY_ROUND: Record<number, PlayerState['houseType']> = { 6: 'wood', 10: 'clay', 13: 'stone' }

const canBuildThisRound = (state: GameState, player: PlayerState, preparation?: RoundPreparationContext) => {
  const round = preparation?.kind === 'before-reveal' ? preparation.nextRound : state.round + 1
  return ROOM_BY_ROUND[round] === player.houseType
}

const listener: CardListenerRegistration = {
  id: 'F087-heiress-room-cost',
  cardIds: [CARD_ID],
  phases: ['computeCosts'],
  actions: ['construct'],
  handler: context => {
    if (context.sourceCard !== CARD_ID || context.player.houseType === 'wood') return
    const discount = context.player.houseType === 'clay' ? { clay: 1 } : { stone: 2 }
    return { trades: [constructUnitDiscountTrade(CARD_ID, discount)], sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [listener],
  effect: {
    id: CARD_ID,
    stageEligibility: { onBeforeStartOfTurn: (state, player, ctx) => canBuildThisRound(state, player, ctx.roundPreparation) },
    onBeforeStartOfTurn: (state, player, ctx) => {
      if (!canBuildThisRound(state, player, ctx?.roundPreparation)) return
      return {
        type: 'leaf',
        actionId: 'construct',
        optional: true,
        sourceCard: CARD_ID,
        actionContext: { maxRooms: 1, targetFarmPolicy: 'own' },
      }
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F087_Heiress = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Heiress",
    deck: "F",
    number: 87,
    category: "FARM_PLANNER",
    desc: ["Immediately before the start of Rounds 6/10/13, you can build 1 <WOOD>/<CLAY>/<STONE> Room for 0 <WOOD>/1 <CLAY>/2 <STONE> less, if possible."],
    cost: {},
    players: "1+",
  },
  impl: cardImpl,
})

export const F087_Heiress_impl = F087_Heiress.impl
