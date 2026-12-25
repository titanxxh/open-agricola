import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'

const CARD_ID = 'F066_GrainElevator'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onPreparation: (state, player) =>
      (player.cardStates[CARD_ID]?.counters?.grain ?? 0) < state.players.length - 1
        ? { type: 'leaf', actionId: 'store-on-card', sourceCard: CARD_ID, params: { grain: 1 } }
        : undefined,
  },
  listeners: [
    {
      id: CARD_ID + '-grain-seeds',
      cardIds: [CARD_ID],
      actionSpaces: ['grain-seeds'],
      phases: ['before'],
      mandatory: true,
      scope: 'any',
      handler: (context) => {
        const owner = context.ownerPlayer ?? context.player
        const grain = owner.cardStates[CARD_ID]?.counters?.grain ?? 0
        if (grain === 0) return
        return {
          sourceCard: CARD_ID,
          flow:
            owner.id === context.player.id
              ? { type: 'leaf', actionId: 'take-from-card', sourceCard: CARD_ID, params: { grain } }
              : {
                  type: 'leaf',
                  actionId: 'special-effect',
                  sourceCard: CARD_ID,
                  targetPlayerId: owner.id,
                  params: { kind: 'set-counter', key: 'grain', value: 0 },
                },
        }
      },
    },
  ],
} satisfies CardImpl

export const F066_GrainElevator = defineMinorCard({
  meta: {
    id: "F066_GrainElevator",
    name: "Grain Elevator",
    deck: "F",
    number: 66,
    category: "CROP_PROVIDER",
    desc: ["Each Preparation Phase, add 1 <GRAIN> from the general supply to this card, up to 1 per opponent. When you/an opponent uses __Grain Seeds__, take/discard all <GRAIN> from this card."],
    cost: { wood: 2 },
    implemented: true,
  },
  presentation: { counters: ['grain'] },
  impl: cardImpl,
})

export const F066_GrainElevator_impl = F066_GrainElevator.impl
