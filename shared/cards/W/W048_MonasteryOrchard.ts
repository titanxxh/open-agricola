import { defineMinorCard } from '../card-source'
import { spaceHasPlayer } from '../../domain/space'
import { spaceEffectsFlow } from '../helpers/space-effects'
import type { CardImpl } from '../registry'

const CARD_ID = 'W048_MonasteryOrchard'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onAllWorkersPlaced: (state, player) => {
      const occupies = (id: string) => state.actionSpaces.some(space => space.id === id && spaceHasPlayer(space, player.id))
      if (!occupies('fruit-seeds') || !occupies('irrigation')) return
      const effects = spaceEffectsFlow(CARD_ID, state, 'fruit-utilization')
      return effects && { ...effects, optional: true }
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W048_MonasteryOrchard = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Monastery Orchard",
    deck: "W",
    number: 48,
    category: "ACTIONS_BOOSTER",
    desc: ["At the end of each Work Phase, if you occupy both the __Fruit Seeds__ and __Irrigation__ action spaces, you can use the effects of the __Fruit Utilization__ action space."],
    cost: { wood: 1 },
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W048_MonasteryOrchard_impl = W048_MonasteryOrchard.impl
