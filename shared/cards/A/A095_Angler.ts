import { defineOccupationCard } from '../card-source'
import type { ActionFlow } from '../../contract/types'
import { readCardExtraData } from '../helpers/card-state'
import type { CardImpl } from '../registry'

const CARD_ID = 'A095_Angler'
const fishingFoodKey = (useId: string) => `fishingFood:${useId}`
const setFishingFood = (useId: string, food: number | undefined): ActionFlow => ({
  type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID,
  params: { kind: 'set-extra-data', key: fishingFoodKey(useId), value: food },
})
const improvement: ActionFlow = { type: 'leaf', actionId: 'improvement', optional: true, sourceCard: CARD_ID }

const cardImpl = {
  listeners: [{
    id: 'A95-angler-remember-fishing-food',
    cardIds: [CARD_ID],
    actionSpaces: ['fishing'],
    phases: ['before'],
    mandatory: true,
    handler: ({ space, actionSpaceUse }) => {
      const useId = actionSpaceUse?.useId
      const food = space.resources.food ?? 0
      if (useId && food <= 2) return { flow: setFishingFood(useId, food), countCardUse: false }
    },
  }, {
    id: 'A95-angler-after-collect',
    cardIds: [CARD_ID],
    actionSpaces: ['fishing'],
    phases: ['after'],
    handler: ({ player, actionSpaceUse }) => {
      const useId = actionSpaceUse?.useId
      if (!useId || readCardExtraData<number>(player, CARD_ID, fishingFoodKey(useId)) === undefined) return
      return { flow: { type: 'seq', children: [setFishingFood(useId, undefined), improvement] } }
    },
  }],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const A095_Angler = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Angler',
    deck: 'A',
    number: 95,
    category: 'ACTIONS_BOOSTER',
    desc: ['Each time after you use the __Fishing__ Accumulation space while there are at most 2 <FOOD> on that space, you get a __Major or Minor Improvement__ action.'],
    cost: {},
    players: '1+',
  },
  impl: cardImpl,
})

export const A095_Angler_impl = A095_Angler.impl
