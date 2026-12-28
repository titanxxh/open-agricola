import { defineMinorCard } from '../../card-source'
import type { CardImpl } from '../../registry'
import { readCardExtraData, writeCardExtraData } from '../../helpers/card-state'
import { farmTokenSelection } from '../../helpers/farm-token-selection'
import { commitFarmOperation } from '../../../domain/farm-operations'

const CARD_ID = 'CWM064_Bonre'

const token = farmTokenSelection(CARD_ID, { resources: { wood: 1 } })
const cardImpl = {
  prerequisiteCheck: (player) => token.candidates(player).length > 0,
  effect: {
    id: CARD_ID,
    onBuy: (_state, player) => token.flow(player),
    resolveChoice: (state, player, choice) => {
      if (
        choice !== 'light' ||
        !player.farmyardSpaceStates?.some((s) => s.sourceCardId === CARD_ID)
      )
        return
      commitFarmOperation(player, {
        kind: 'space-states',
        sourceCardId: CARD_ID,
        positions: [],
        states: player.farmyardSpaceStates.filter((s) => s.sourceCardId !== CARD_ID),
      })
      writeCardExtraData(player, CARD_ID, 'litRound', state.round)
    },
  },
  listeners: [
    {
      id: CARD_ID + '-light',
      cardIds: [CARD_ID],
      actions: ['anytime'],
      phases: ['anytime'],
      handler: ({ player }) =>
        player.farmyardSpaceStates?.some((s) => s.sourceCardId === CARD_ID)
          ? {
              sourceCard: CARD_ID,
              flow: {
                type: 'leaf',
                actionId: 'emit-choice',
                sourceCard: CARD_ID,
                params: { options: [{ value: 'light', labelKey: `cards.${CARD_ID}.name` }] },
              },
            }
          : undefined,
    },
    {
      id: CARD_ID + '-cook',
      cardIds: [CARD_ID],
      actions: ['compute-exchanges'],
      phases: ['computeExchanges'],
      handler: ({ state, player }) =>
        readCardExtraData(player, CARD_ID, 'litRound') === state.round
          ? {
              sourceCard: CARD_ID,
              extraExchanges: ([
                ['sheep', 2],
                ['boar', 3],
                ['cattle', 4],
              ] as const).map(([animal, food]) => ({
                from: { [animal]: 1 },
                to: { food },
                triggers: ['anytime'],
                sourceId: CARD_ID,
              })),
            }
          : undefined,
    },
  ],
} satisfies CardImpl

export const CWM064_Bonre = defineMinorCard({
  meta: {
    isCookery: true,

    id: 'CWM064_Bonre',
    name: "Bonfire",
    deck: 'CWM',
    number: 64,
    desc: [
      'Place 1<WOOD> from the general supply on an unused farmyard space. It counts as used until you return the <WOOD>. You may return it at any time to cook for the rest of that round.',
      '<SHEEP><ARROW>2<FOOD>    <BOAR><ARROW>3<FOOD>    <CATTLE><ARROW>4<FOOD>',
    ],
    cost: { wood: 1 },
    vp: 0,
    prerequisite: '1 Unused space',
    players: '1+',
    passing: false,
    extraVp: false,
    implemented: true,
    artUrl: '/assets/classic/CWM/CWM064.png',
  },
  impl: cardImpl,
})

export const CWM064_Bonre_impl = CWM064_Bonre.impl
