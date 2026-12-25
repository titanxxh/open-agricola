import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { OCCUPIED_SPACE_CHOICE_PREFIX } from '../../actions/helpers/placement-constants'
import { individualFoodCostRequest } from '../../actions/helpers/individual-food-cost'
import { harvestRounds } from '../../contract/state-constants'
import { readCardExtraData, writeCardExtraData } from '../helpers/card-state'

const CARD_ID = 'H129_FreedomFighter'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (s, p) => {
      const inHarvest = ['harvest', 'field', 'feeding', 'breeding'].includes(s.roundPhase)
      const nextHarvest = harvestRounds.find(round => round > s.round || (round === s.round && !inHarvest))
      writeCardExtraData(p, CARD_ID, 'through', nextHarvest ?? s.round)
      return { type: 'leaf', actionId: 'individual-food-cost', sourceCard: CARD_ID, params: { food: 2 } }
    },
    projectInteractionRequest: (_s, p, request, actionId) =>
      actionId === 'individual-food-cost' && request.kind === 'choice' ? individualFoodCostRequest(p, 2) : request,
  },
  listeners: [{
    id: CARD_ID + '-occupied', cardIds: [CARD_ID], actions: ['place-farmer'], phases: ['computeArgs'],
    handler: ({ state, player }) => {
      if ((readCardExtraData<number>(player, CARD_ID, 'through') ?? 0) < state.round
        || state.roundPhase !== 'work') return
      return {
        sourceCard: CARD_ID,
        extraOptions: state.actionSpaces.filter(s => s.takenBy.some(w => w.playerId !== player.id))
          .map(s => ({ value: OCCUPIED_SPACE_CHOICE_PREFIX + s.id, labelKey: s.nameKey, sourceCard: CARD_ID })),
      }
    },
  }],
} satisfies CardImpl

export const H129_FreedomFighter = defineOccupationCard({
  meta: {
    id: "H129_FreedomFighter",
    name: "Freedom Fighter",
    deck: "H",
    number: 129,
    category: "ACTIONS_BOOSTER",
    desc: ["When you play this card, pay 2 additional <FOOD>. Until the next Harvest, you can use action spaces even if they are occupied by other players' People."],
    cost: {},
    players: "3+",
    implemented: true,
  },
  impl: cardImpl,
})

export const H129_FreedomFighter_impl = H129_FreedomFighter.impl
