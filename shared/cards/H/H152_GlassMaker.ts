import { defineOccupationCard } from '../card-source'
import { gainLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'H152_GlassMaker'

export const H152_GlassMaker = defineOccupationCard({
  meta: {
    id: "H152_GlassMaker",
    name: "Glass Maker",
    deck: "H",
    number: 152,
    category: "ACTIONS_BOOSTER",
    desc: ["You immediately get 1 <REED>. Each time you take a __Build Rooms__ action from an action space, you can take a __Renovation__ action instead and vice versa."],
    cost: {},
    players: "4+",
    implemented: true,
  },
  impl: {
    effect: { id: CARD_ID, onBuy: () => gainLeaf(CARD_ID, { reed: 1 }) },
    listeners: [
      {
        id: CARD_ID,
        cardIds: [CARD_ID],
        actions: ['construct', 'renovate-house'],
        requiresTrueAction: true,
        phases: ['computeReplace'],
        handler: ({ actionId, actionContext, sourceCard, space }) => {
          const origin = actionContext?.sourceLocation as { kind?: string } | undefined
          if (actionContext?.checkedReplaceAction || sourceCard === CARD_ID) return
          if (origin?.kind !== 'actionSpace' && (sourceCard ? sourceCard !== space.id : !space.flow)) return
          return {
            decline: true,
            sourceCard: CARD_ID,
            alternativeFlow: {
              type: 'leaf',
              actionId: actionId === 'construct' ? 'renovate-house' : 'construct',
              sourceCard: CARD_ID,
            },
          }
        },
      },
    ],
  },
})
