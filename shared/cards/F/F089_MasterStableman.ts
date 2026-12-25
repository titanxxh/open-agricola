import { defineOccupationCard } from '../card-source'
import { BASE_ANIMAL_KEYS } from '../../contract/animals'
import type { CardListenerRegistration } from '../card-listeners'
import { isAccumulationSpace } from '../helpers/action-space-categories'
import { collectTakeAmount, getCollectSource, isSpaceUseCollection } from '../helpers/partial-take'
import type { CardImpl } from '../registry'

const CARD_ID = 'F089_MasterStableman'
const listener: CardListenerRegistration = {
  id: 'F089-master-stableman-before-animal-collect',
  cardIds: [CARD_ID],
  phases: ['before'],
  actions: ['collect'],
  handler: context => {
    if (!isSpaceUseCollection(context.actionContext, true)) return
    const source = getCollectSource(context)
    if (!source || source.id !== context.space.id || !isAccumulationSpace(source)) return
    const animals = BASE_ANIMAL_KEYS.reduce((sum, animal) => sum + collectTakeAmount(context, animal), 0)
    if (animals < 2) return
    return {
      flow: {
        type: 'leaf',
        actionId: 'stables',
        optional: true,
        sourceCard: CARD_ID,
        actionContext: { max: 2, exactCost: { wood: 1, max: 2 }, targetFarmPolicy: 'own' },
      },
      sourceCard: CARD_ID,
    }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F089_MasterStableman = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Master Stableman",
    deck: "F",
    number: 89,
    category: "FARM_PLANNER",
    desc: ["Immediately before each time you use a Person action to get 2 or more Animals from an accumulation space, you can build up to 2 <STABLE> for 1 <WOOD> each."],
    cost: {},
    players: "1+",
  },
  impl: cardImpl,
})

export const F089_MasterStableman_impl = F089_MasterStableman.impl
