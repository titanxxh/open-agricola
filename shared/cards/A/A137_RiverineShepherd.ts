import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookResult } from '../../actions/hooks'
import { createPartialTakeFromSpaceLeaf } from '../helpers/partial-take'
import type { ActionFlow } from '../../contract/types'
import type { CardImpl } from '../registry'

const CARD_ID = 'A137_RiverineShepherd'
const listener: CardListenerRegistration = {
  id: 'A137-riverine-shepherd-before-market-or-reed-bank',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: 'all',
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (!context.space) return

    const spaceId = context.space.id
    let otherSpaceId: string
    let resourceType: 'reed' | 'sheep'

    if (spaceId === 'sheep-market') {
      otherSpaceId = 'reed-bank'
      resourceType = 'reed'
    } else if (spaceId === 'reed-bank') {
      otherSpaceId = 'sheep-market'
      resourceType = 'sheep'
    } else {
      return
    }

    const otherSpace = context.state.actionSpaces.find((s) => s.id === otherSpaceId)
    if (!otherSpace || (otherSpace.resources[resourceType] ?? 0) <= 0) return

    return {
      flow: {
        type: 'seq',
        optional: true,
        children: [
          createPartialTakeFromSpaceLeaf({
            sourceCard: CARD_ID,
            targetSpaceId: otherSpace.id,
            spaceName: otherSpace.nameKey,
            resource: resourceType,
            includeEffectPreview: true,
          }),
        ],
      } as ActionFlow,
      sourceCard: CARD_ID,
    }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const A137_RiverineShepherd = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Riverine Shepherd",
    deck: "A",
    number: 137,
    category: "GOODS_PROVIDER",
    desc: ["Each time you use the __Sheep Market__ or __Reed Bank__ accumulation space, you can also take 1 good from the respective other accumulation space, if possible."],
    cost: {},
    players: "3+",
  },
  impl: cardImpl,
})

export const A137_RiverineShepherd_impl = A137_RiverineShepherd.impl
