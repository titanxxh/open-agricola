import { defineOccupationCard } from '../../card-source'
import type { CardImpl } from '../../registry'
import { gainLeaf, returnToSpaceThenGainFlow } from '../../helpers/pay-gain-node'
import { getAccumulationCollection } from '../../helpers/event-provenance'

const CARD_ID = 'CWM024_GemHunter'

const cardImpl = {
  listeners: [
    {
      id: CARD_ID + '-clay',
      cardIds: [CARD_ID],
      actions: ['collect'],
      phases: ['after'],
      handler: (context) => {
        const collection = getAccumulationCollection(context)
        if (!collection || !collection.resources.clay) return
        if (context.state.round <= 9 && collection.resources.clay >= 3 && !collection.space.resources.clay) {
          return returnToSpaceThenGainFlow({
            cardId: CARD_ID, targetSpaceId: collection.space.id, cost: { clay: 1 }, gain: { stone: 1 },
          })
        }
        return { sourceCard: CARD_ID, flow: gainLeaf(CARD_ID, { stone: 1 }) }
      },
    },
  ],
} satisfies CardImpl

export const CWM024_GemHunter = defineOccupationCard({
  meta: {
    id: 'CWM024_GemHunter',
    name: "Gem Hunter",
    deck: 'CWM',
    number: 24,
    desc: ["Whenever you receive <CLAY> from an accumulation space, you also get 1 <STONE>. In round 9 or earlier, if that space has at least 3 <CLAY>, you must leave 1 <CLAY> there to get that <STONE>."],
    cost: {},
    vp: 0,
    prerequisite: "",
    players: '1+',
    passing: false,
    extraVp: false,
    implemented: true,
    artUrl: '/assets/classic/CWM/CWM024.png',
  },
  impl: cardImpl,
})

export const CWM024_GemHunter_impl = CWM024_GemHunter.impl
