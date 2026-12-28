import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookPhase, ActionHookResult } from '../../actions/hooks'
import { canStartGrantedAction } from '../helpers/granted-action'
import type { CardImpl } from '../registry'
import type { PlayerState } from '../../contract/types'

const CARD_ID = 'E086_PenBuilder'
const CAPACITY_RULE = { counter: 'discards', capacityPerUnit: 2 }
const DISCARD_WOOD = { cardId: CARD_ID, actionId: 'discard-goods', params: { wood: 1 } }
const readCapacity = (player: PlayerState): number =>
  (player.cardStates?.[CARD_ID]?.counters?.[CAPACITY_RULE.counter] ?? 0) * CAPACITY_RULE.capacityPerUnit
const anytimeListener: CardListenerRegistration = {
  id: 'E86-pen-builder-anytime',
  cardIds: [CARD_ID],
  actions: ['anytime'],
  phases: ['anytime' as ActionHookPhase],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (!canStartGrantedAction(DISCARD_WOOD, context.state, context.player, context.actionHooks)) return
    return {
      flow: {
        type: 'seq',
        children: [
          { type: 'leaf', actionId: DISCARD_WOOD.actionId, sourceCard: CARD_ID, params: DISCARD_WOOD.params },
          { type: 'leaf', actionId: 'add-animal-capacity', sourceCard: CARD_ID, params: { ...CAPACITY_RULE, amount: 1 } },
        ],
      },
      sourceCard: CARD_ID,
    }
  },
}

const cardImpl = {
  listeners: [anytimeListener],
  effect: {
  id: CARD_ID,
  onComputeAnimalZones: (player, zones, _state) => {
    const capacity = readCapacity(player)
    if (capacity <= 0) return
    zones.push({
      id: `card:${CARD_ID}`,
      zoneType: 'card',
      cardId: CARD_ID,
      capacity,
      animalType: null,
      animalCount: 0,
      allowedAnimalType: null,
    })
  },
  getInvalidAnimals: () => [],
},
  reaches: [] as readonly string[],
} satisfies CardImpl

export const E086_PenBuilder = defineOccupationCard({
  presentation: { counters: ['discards'] },
  meta: {
    id: CARD_ID,
    name: 'Pen Builder',
    deck: 'E',
    number: 86,
    category: 'FARM_PLANNER',
    desc: ['At any time, you can discard 1 <WOOD> from your supply. This card can hold two animals of any type for each <WOOD> discarded this way.'],
    cost: {},
    animalHolder: true,
    players: '1+',
  },
  impl: cardImpl,
})

export const E086_PenBuilder_impl = E086_PenBuilder.impl
