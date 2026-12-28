import { defineOccupationCard } from '../card-source'
import { createEventQuery } from '../../events/query'
import type { CardListenerContext } from '../card-listeners'
import type { ActionFlow } from '../../contract/types'
import { sumResourceMovedToPlayer } from '../helpers/event-provenance'

const CARD_ID = 'H114_Planter'

function sowGain({ player, ownerPlayer, state, actionEvents, actionId }: CardListenerContext) {
  if (state.roundPhase === 'field') return
  const target = ownerPlayer ?? player
  const amount =
    actionId === 'exchange'
      ? createEventQuery(actionEvents ?? [])
          .filter('resource.exchanged')
          .reduce(
            (n, e) =>
              n + (e.gainedTo.kind === 'player' && e.gainedTo.playerId === target.id ? (e.gained.grain ?? 0) : 0),
            0,
          )
      : sumResourceMovedToPlayer(actionEvents, 'grain', target.id, e => e.trigger?.phase !== 'private-field-phase')
  if (!amount) return
  const flow: ActionFlow = {
    type: 'leaf',
    actionId: 'sow',
    sourceCard: CARD_ID,
    targetPlayerId: target.id,
    optional: true,
    actionContext: {
      trueAction: false,
      cropType: 'grain',
      maxSeedSelections: amount,
      maxSelections: amount,
      minSelections: 1,
      autoResolveSingleSelection: true,
    },
  }
  return { flow }
}

export const H114_Planter = defineOccupationCard({
  meta: {
    id: "H114_Planter",
    name: "Planter",
    deck: "H",
    number: 114,
    category: "CROP_PROVIDER",
    desc: ["You can immediately sow each <GRAIN> that you obtain outside the Field Phase."],
    cost: {},
    players: "1+",
    implemented: true,
  },
  impl: {
    listeners: [
      {
        id: CARD_ID + '-move',
        cardIds: [CARD_ID],
        events: ['resource.moved'],
        phases: ['after'],
        scope: 'any',
        handler: sowGain,
      },
      {
        id: CARD_ID + '-trade',
        cardIds: [CARD_ID],
        actions: ['exchange'],
        scope: 'any',
        phases: ['after'],
        handler: sowGain,
      },
    ],
  },
})
