import { filterActionSpacesByIds, isSpaceOccupied } from '../../../domain/space'
import { defineOccupationCard } from '../../card-source'
import { ownerSpecialEffect } from '../../helpers/action-space-tokens'
import { ACTION_SPACE_ATTACHMENTS_KEY, getActionSpaceAttachments, type ActionSpaceAttachment } from '../../helpers/card-state'
import { gainLeaf } from '../../helpers/pay-gain-node'
import { getBoardColumnSpaceIds } from '../../helpers/round-action-topology'
import { readRoundRecord, spaceUseRecordListener } from '../../helpers/round-record'
import type { CardImpl } from '../../registry'

const CARD_ID = 'CFL056_FlemishPatriot'
type FirstUseByPlayer = Record<string, string>

const setAttachments = (ownerId: string, entries: ActionSpaceAttachment[]) =>
  ownerSpecialEffect(CARD_ID, ownerId, {
    kind: 'set-extra-data',
    key: ACTION_SPACE_ATTACHMENTS_KEY,
    value: entries.map(({ spaceId, resources }) => ({ spaceId, resources: { ...resources } })),
  })

const cardImpl = {
  listeners: [
    spaceUseRecordListener<FirstUseByPlayer>({
      cardId: CARD_ID,
      record: (first = {}, { actor, useId }) => first[actor.id] ? undefined : { ...first, [actor.id]: useId },
    }),
    {
      id: CARD_ID + '-distribute',
      cardIds: [CARD_ID],
      actionSpaces: 'all',
      phases: ['after'],
      mandatory: true,
      handler: ({ state, player, space, actionSpaceUse }) => {
        const useId = actionSpaceUse?.useId
        if (state.round % 2 !== 0 || !useId) return
        if (readRoundRecord<FirstUseByPlayer>(state, CARD_ID)?.[player.id] !== useId) return
        const gain = gainLeaf(CARD_ID, { food: 1 })
        const emptySpaces = filterActionSpacesByIds(state, getBoardColumnSpaceIds(state, space.id))
          .filter(candidate => !isSpaceOccupied(candidate))
        if (!emptySpaces.length) return { flow: gain }

        const attachments = new Map(getActionSpaceAttachments(player, CARD_ID).map(entry => [entry.spaceId, entry]))
        for (const { id } of emptySpaces) {
          const food = attachments.get(id)?.resources.food ?? 0
          attachments.set(id, { spaceId: id, resources: { food: food + 1 } })
        }
        return { flow: { type: 'seq', children: [gain, setAttachments(player.id, [...attachments.values()])] } }
      },
    },
    {
      id: CARD_ID + '-retrieve',
      cardIds: [CARD_ID],
      actionSpaces: 'all',
      phases: ['before'],
      scope: 'any',
      mandatory: true,
      handler: ({ ownerPlayer, triggerPlayer, player, space }) => {
        const owner = ownerPlayer ?? player
        const attachments = getActionSpaceAttachments(owner, CARD_ID)
        const food = attachments.find(entry => entry.spaceId === space.id)?.resources.food
        if (!food) return
        return {
          flow: {
            type: 'seq',
            targetPlayerId: (triggerPlayer ?? player).id,
            children: [
              setAttachments(owner.id, attachments.filter(entry => entry.spaceId !== space.id)),
              gainLeaf(CARD_ID, { food }),
            ],
          },
        }
      },
    },
  ],
} satisfies CardImpl

export const CFL056_FlemishPatriot = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Flemish Patriot',
    deck: 'CFL',
    number: 56,
    players: '4+',
    desc: ['In each even-numbered round, you receive 1 <FOOD> after you use your first Action space. Then place 1 <FOOD> from the general supply on each unoccupied Action space in the same column. The next player to use each space receives its <FOOD>, even in a later round.'],
    implemented: true,
    artUrl: 'assets/classic/CFL/CFL056.png',
  },
  presentation: { actionSpaceAttachments: true },
  impl: cardImpl,
})
