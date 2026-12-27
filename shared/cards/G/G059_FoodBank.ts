import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import type { CardImpl } from '../registry'
import type { ActionFlow, GameState } from '../../contract/types'
import { openRoundForSpace } from '../../actions/helpers/placement-availability'
import { getAvailableStableSupplyCount } from '../../domain/supply-tokens'
import { getReservedActionSpaces, setReservedActionSpaces } from '../helpers/card-state'
import { gainLeaf, payLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'G059_FoodBank'
const CHOICE_PREFIX = 'food-bank:'

const placeableSpaces = (state: GameState) =>
  state.actionSpaces.filter(
    (space) => !space.id.startsWith('card-worker:') && openRoundForSpace(state, space) <= state.round,
  )

const placement = (state: GameState): ActionFlow => ({
  type: 'seq',
  children: [
    payLeaf({ cardId: CARD_ID, cost: { stable: 1 } }),
    {
      type: 'leaf',
      actionId: 'emit-choice',
      sourceCard: CARD_ID,
      params: {
        options: placeableSpaces(state).map((space) => ({
          value: CHOICE_PREFIX + space.id,
          labelKey: space.nameKey,
        })),
      },
    },
  ],
})

const listener: CardListenerRegistration = {
  id: `${CARD_ID}-opponent-use`,
  cardIds: [CARD_ID],
  actionSpaces: 'all',
  beforeAdmission: 'triggerOnly',
  phases: ['before'],
  scope: 'opponent',
  mandatory: true,
  handler: ({ ownerPlayer, space }) => {
    if (!ownerPlayer || !space || !getReservedActionSpaces(ownerPlayer, CARD_ID).includes(space.id)) return
    return { flow: { ...gainLeaf(CARD_ID, { food: 1 }), targetPlayerId: ownerPlayer.id }, sourceCard: CARD_ID }
  },
}

const cardImpl = {
  prerequisiteCheck: (player, state) => !!state && getAvailableStableSupplyCount(state, player) > 0,
  listeners: [listener],
  effect: {
    id: CARD_ID,
    onBuy: (state) => placement(state),
    resolveChoice: (state, player, choice) => {
      if (!choice.startsWith(CHOICE_PREFIX)) return
      const spaceId = choice.slice(CHOICE_PREFIX.length)
      if (!placeableSpaces(state).some((space) => space.id === spaceId)) return
      setReservedActionSpaces(player, CARD_ID, [spaceId])
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G059_FoodBank = defineMinorCard({
  presentation: { reservedActionSpaces: true },
  meta: {
    id: "G059_FoodBank",
    name: "Food Bank",
    deck: "G",
    number: 59,
    category: "FOOD_PROVIDER",
    desc: ["Place 1 <STABLE> from your supply on an action space of your choice, irretrievably. Each time another player uses that action space, you get 1 <FOOD> from the general supply."],
    cost: { wood: 2 },
    prerequisite: "1 Occupation",
    occupationPrerequisites: { min: 1 },
    implemented: true,
  },
  impl: cardImpl,
})

export const G059_FoodBank_impl = G059_FoodBank.impl
