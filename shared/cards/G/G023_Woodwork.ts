import { defineMinorCard } from '../card-source'
import { fenceAction } from '../../actions/effects/fencing'
import { stablesAction } from '../../actions/effects/stables'
import type { ActionFlow } from '../../contract/types'

const CARD_ID = 'G023_Woodwork'

export const G023_Woodwork = defineMinorCard({
  meta: {
    id: "G023_Woodwork",
    name: "Woodwork",
    deck: "G",
    number: 23,
    category: "ACTIONS_BOOSTER",
    desc: ["Each time you use the __Build Fences__ action on an action space, you can also take the __Build Stables__ action, and vice versa. You can take these actions in any order."],
    cost: { wood: 1 },
    implemented: true,
  },
  impl: {
    listeners: [
      {
        id: CARD_ID,
        cardIds: [CARD_ID],
        actions: ['fence', 'stables'],
        requiresTrueAction: true,
        phases: ['computeReplace'],
        handler: ({ state, player, actionId, space, sourceCard, actionContext, actionHooks }) => {
          if (actionContext?.checkedReplaceAction || (sourceCard ? sourceCard !== space.id : !space.flow)) return
          if (
            !fenceAction.canBeExecutedByPlayer(state, player, { actionHooks }) ||
            !stablesAction.canBeExecutedByPlayer(state, player, { actionHooks })
          )
            return
          const step = (key: string): ActionFlow => ({
            type: 'leaf',
            actionId: key,
            sourceCard: CARD_ID,
            actionContext: {
              ...(key === actionId && key === 'stables' && actionContext?.specialStable ? { specialStable: true } : {}),
              ...(key === 'fence'
                ? { fencePolicy: { cancelPolicy: 'forbidCancel' } }
                : { cancelPolicy: 'forbidCancel' }),
            },
          })
          return {
            decline: true,
            sourceCard: CARD_ID,
            alternativeFlow: {
              type: 'xor',
              choiceLabelKey: 'cards.G023_Woodwork.name',
              children: [
                { type: 'seq', choiceLabelKey: 'actions.fence.name', children: [step('fence'), step('stables')] },
                { type: 'seq', choiceLabelKey: 'actions.stables.name', children: [step('stables'), step('fence')] },
              ],
            },
          }
        },
      },
    ],
  },
})
