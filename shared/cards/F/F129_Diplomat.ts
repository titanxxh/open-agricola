import { readCardExtraData } from '../helpers/card-state'
import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import type { ActionFlow } from '../../contract/types'
import { otherOccupiedSpaceGrants } from '../../actions/helpers/placement-availability'
import { OCCUPIED_SPACE_CHOICE_PREFIX } from '../../actions/helpers/placement-constants'

const CARD_ID = 'F129_Diplomat'

const spendUse = (): ActionFlow => ({
  type: 'leaf',
  actionId: 'special-effect',
  sourceCard: CARD_ID,
  params: { kind: 'increment-counter', key: 'uses', amount: -1 },
})

const pending = (value: string | null): ActionFlow => ({
  type: 'leaf', sourceCard: CARD_ID, actionId: 'special-effect', params: { kind: 'set-extra-data', key: 'pendingSpace', value },
})

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (state) => ({
      type: 'leaf',
      actionId: 'special-effect',
      sourceCard: CARD_ID,
      params: { kind: 'set-counter', key: 'uses', value: state.round <= 7 ? 2 : 1 },
    }),
  },
  listeners: [
    {
      id: CARD_ID + '-occupied',
      cardIds: [CARD_ID],
      actions: ['place-farmer'],
      phases: ['computeArgs'],
      handler: ({ state, player }) => {
        if (state.round !== 14 || (player.cardStates[CARD_ID]?.counters?.uses ?? 0) <= 0) return
        return {
          sourceCard: CARD_ID,
          occupiedSpaceCost: spendUse(),
          extraOptions: state.actionSpaces
            .filter((s) => s.takenBy.some((w) => w.playerId !== player.id))
            .map((s) => ({
              value: OCCUPIED_SPACE_CHOICE_PREFIX + s.id,
              labelKey: s.nameKey,
              sourceCard: CARD_ID,
            })),
        }
      },
    },
    {
      id: CARD_ID + '-spend',
      cardIds: [CARD_ID],
      actionSpaces: 'all',
      phases: ['before'],
      mandatory: true,
      handler: (context) => {
        if (
          context.state.round !== 14 ||
          !context.actionSpaceUse?.newPlacement ||
          !context.space.takenBy.some((w) => w.playerId !== context.player.id)
        )
          return
        if ((context.player.cardStates[CARD_ID]?.counters?.uses ?? 0) <= 0) return
        const other = otherOccupiedSpaceGrants(context, CARD_ID)
        if (other.some(grant => !grant.occupiedSpaceCost || grant.extraData?.settlesOccupiedSpaceCosts)) return
        return { sourceCard: CARD_ID, flow: other.length ? pending(context.space.id) : spendUse() }
      },
    },
    {
      id: CARD_ID + '-settle', cardIds: [CARD_ID], actionSpaces: 'all', phases: ['immediatelyAfter'], mandatory: true, requiresNewPlacement: true,
      handler: ctx => {
        if (readCardExtraData(ctx.player, CARD_ID, 'pendingSpace') !== ctx.space.id) return
        const costs = otherOccupiedSpaceGrants(ctx, CARD_ID).flatMap(grant => grant.occupiedSpaceCost ? [grant.occupiedSpaceCost] : [])
        const pay: ActionFlow = costs.length ? { type: 'xor', children: [spendUse(), ...costs] } : spendUse()
        return { sourceCard: CARD_ID, flow: { type: 'seq', children: [pending(null), pay] } }
      },
    },
  ],
} satisfies CardImpl

export const F129_Diplomat = defineOccupationCard({
  meta: {
    id: "F129_Diplomat",
    name: "Diplomat",
    deck: "F",
    number: 129,
    category: "ACTIONS_BOOSTER",
    desc: ["Once in Round 14, you can use an action space even if it is occupied by other players. If you play this card in Round 7 or before, you can do this twice (instead of once)."],
    cost: {},
    players: "3+",
    implemented: true,
  },
  presentation: { counters: ['uses'] },
  impl: cardImpl,
})

export const F129_Diplomat_impl = F129_Diplomat.impl
