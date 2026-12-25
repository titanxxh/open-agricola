import { defineOccupationCard } from '../card-source'
import { OCCUPIED_SPACE_CHOICE_PREFIX } from '../../actions/helpers/placement-constants'
import type { CardListenerRegistration } from '../card-listeners'
import type { CardImpl } from '../registry'

const CARD_ID = 'H150_FieldWarden'
const SPACE_IDS = ['vegetable-seeds', 'farmland', 'cultivation']

const listener: CardListenerRegistration = {
  id: 'H150-field-warden-occupied-spaces',
  cardIds: [CARD_ID],
  phases: ['computeArgs'],
  actions: ['place-farmer'],
  handler: ({ state, player, actionHooks }) => {
    const spaces = state.actionSpaces.filter(space => SPACE_IDS.includes(space.id)
      && space.takenBy.some(worker => worker.playerId !== player.id)
      && space.canBeExecutedByPlayer(state, player, { actionHooks }))
    if (spaces.length === 0) return
    return {
      extraOptions: spaces.map(space => ({
        value: OCCUPIED_SPACE_CHOICE_PREFIX + space.id,
        labelKey: space.nameKey,
        sourceCard: CARD_ID,
      })),
      sourceCard: CARD_ID,
    }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H150_FieldWarden = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Field Warden",
    deck: "H",
    number: 150,
    category: "ACTIONS_BOOSTER",
    desc: ["You can use the __Vegetable Seeds__, __Farmland__, and __Cultivation__ action spaces even if they are occupied by another player's Person."],
    cost: {},
    players: "4+",
  },
  impl: cardImpl,
})

export const H150_FieldWarden_impl = H150_FieldWarden.impl
