import { getRoundActionSpaceUses } from '../../../domain/action-space-use'
import { filterActionSpacesByIds, isSpaceOccupied } from '../../../domain/space'
import { defineOccupationCard } from '../../card-source'
import { ownerSpecialEffect } from '../../helpers/action-space-tokens'
import { ACTION_SPACE_ATTACHMENTS_KEY, getActionSpaceAttachments, readCardExtraData, writeCardExtraData, type ActionSpaceAttachment } from '../../helpers/card-state'
import { gainLeaf } from '../../helpers/pay-gain-node'
import { getBoardColumnSpaceIds } from '../../helpers/round-action-topology'
import type { CardImpl } from '../../registry'

const CARD_ID = 'CFL056_FlemishPatriot'
const FIRST_USE_ID = 'firstUseId'

const setAttachments = (ownerId: string, entries: ActionSpaceAttachment[]) =>
  ownerSpecialEffect(CARD_ID, ownerId, {
    kind: 'set-extra-data',
    key: ACTION_SPACE_ATTACHMENTS_KEY,
    value: entries.map(({ spaceId, resources }) => ({ spaceId, resources: { ...resources } })),
  })

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (state, player, _payment, context) => {
      if (state.round % 2 !== 0) return
      // Lessons can play this occupation between the entry and completion of the first use.
      const first = [...state.events, ...(context?.transactionEvents ?? [])].find(event =>
        event.type === 'actionSpace.useStarted' && event.round === state.round && event.actorPlayerId === player.id)
      if (first?.type === 'actionSpace.useStarted') writeCardExtraData(player, CARD_ID, FIRST_USE_ID, first.useId)
    },
  },
  listeners: [
    {
      id: CARD_ID + '-first-use',
      cardIds: [CARD_ID],
      actionSpaces: 'all',
      phases: ['before'],
      mandatory: true,
      handler: ({ state, player, actionSpaceUse, transactionEvents }) => {
        const useId = actionSpaceUse?.useId
        if (state.round % 2 !== 0 || !useId) return
        // The entry receipt is visible here even when the use and its completion share a transaction.
        if (getRoundActionSpaceUses(state, player.id, useId, transactionEvents).length !== 1) return
        return {
          countCardUse: false,
          flow: ownerSpecialEffect(CARD_ID, player.id, { kind: 'set-extra-data', key: FIRST_USE_ID, value: useId }),
        }
      },
    },
    {
      id: CARD_ID + '-distribute',
      cardIds: [CARD_ID],
      actionSpaces: 'all',
      phases: ['after'],
      mandatory: true,
      handler: ({ state, player, space, actionSpaceUse }) => {
        const useId = actionSpaceUse?.useId
        if (state.round % 2 !== 0 || !useId) return
        if (readCardExtraData(player, CARD_ID, FIRST_USE_ID) !== useId) return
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
