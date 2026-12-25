import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { ACTION_SPACE_ATTACHMENTS_KEY, getActionSpaceAttachments, readCardExtraData } from '../helpers/card-state'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'
import type { GameState, PlayerState } from '../../contract/types'

const CARD_ID = 'H112_Returnee'
const lastSpaceUsed = (state: GameState, player: PlayerState) => state.events
  .filter(event => event.type === 'actionSpace.useStarted')
  .filter(event => event.round === state.round && event.workPhase && event.actorPlayerId === player.id)
  .at(-1)?.spaceId
const listener: CardListenerRegistration = {
  id: 'H112-returnee-before-attached-space',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: 'all',
  mandatory: true,
  handler: ({ state, player, space }) => {
    if (readCardExtraData(player, CARD_ID, 'dueRound') !== state.round) return
    if (!getActionSpaceAttachments(player, CARD_ID).some(item => item.spaceId === space.id)) return
    return {
      flow: {
        type: 'seq',
        children: [
          {
            type: 'leaf',
            actionId: 'special-effect',
            sourceCard: CARD_ID,
            params: { kind: 'set-extra-data', key: ACTION_SPACE_ATTACHMENTS_KEY, value: [] },
          },
          gainLeaf(CARD_ID, { grain: 1 }),
        ],
      },
      sourceCard: CARD_ID,
    }
  },
}

const cardImpl = {
  listeners: [listener],
  effect: {
    id: CARD_ID,
    onAllWorkersPlaced: (state, player) => {
      const spaceId = lastSpaceUsed(state, player)
      return {
        type: 'seq',
        children: [
          {
            type: 'leaf',
            actionId: 'special-effect',
            sourceCard: CARD_ID,
            params: { kind: 'set-extra-data', key: 'dueRound', value: state.round + 1 },
          },
          {
            type: 'leaf',
            actionId: 'special-effect',
            sourceCard: CARD_ID,
            params: {
              kind: 'set-extra-data',
              key: ACTION_SPACE_ATTACHMENTS_KEY,
              value: spaceId ? [{ spaceId, resources: { grain: 1 } }] : [],
            },
          },
        ],
      }
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H112_Returnee = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Returnee",
    deck: "H",
    number: 112,
    category: "CROP_PROVIDER",
    desc: ["At the end of each Work Phase, place 1 <GRAIN> on the last action space you used. You only get it if you use that space again next Round. Otherwise, discard it."],
    cost: {},
    players: "1+",
  },
  presentation: { actionSpaceAttachments: true },
  impl: cardImpl,
})

export const H112_Returnee_impl = H112_Returnee.impl
