import { defineOccupationCard } from '../../card-source'
import type { CardImpl } from '../../registry'
import { lastWorkPhaseSpaceListener, readLastWorkPhaseSpace } from '../../helpers/round-record'
import { gainLeaf } from '../../helpers/pay-gain-node'
import { ACTION_SPACE_ATTACHMENTS_KEY, getActionSpaceAttachments, readCardExtraData } from '../../helpers/card-state'

const CARD_ID = 'CFL044_Returnee'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onAllWorkersPlaced: (state, player) => {
      const spaceId = readLastWorkPhaseSpace(state, player, CARD_ID)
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
  listeners: [
    lastWorkPhaseSpaceListener(CARD_ID),
    {
      id: CARD_ID + '-retrieve',
      cardIds: [CARD_ID],
      actionSpaces: 'all',
      phases: ['before'],
      mandatory: true,
      handler: (context) => {
        const due = readCardExtraData<number>(context.player, CARD_ID, 'dueRound')
        const attachments = getActionSpaceAttachments(context.player, CARD_ID)
        if (due !== context.state.round || !attachments.some(item => item.spaceId === context.space.id)) return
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
        }
      },
    },
  ],
} satisfies CardImpl

export const CFL044_Returnee = defineOccupationCard({
  meta: {
    id: 'CFL044_Returnee',
    name: 'Returnee',
    deck: 'CFL',
    number: 44,
    players: '1+',
    desc: [
      'At the end of each work phase, put 1 <GRAIN> from the general supply on the action space you used last. In the next round, if you use that space, take that <GRAIN> first; otherwise discard it.',
    ],
    rules: ['Other players leave this <GRAIN> in place. Discard it at the end of the next work phase if you have not taken it.'],
    implemented: true,
    artUrl: 'assets/classic/CFL/CFL044.png',
  },
  presentation: { actionSpaceAttachments: true },
  impl: cardImpl,
})
