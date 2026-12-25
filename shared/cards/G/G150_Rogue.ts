import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { otherOccupiedSpaceGrants } from '../../actions/helpers/placement-availability'
import { OCCUPIED_SPACE_CHOICE_PREFIX } from '../../actions/helpers/placement-constants'
import { collectCardsAs } from '../helpers/card-type'
import { readCardExtraData } from '../helpers/card-state'
import type { ActionFlow, PlayerState } from '../../contract/types'

const CARD_ID = 'G150_Rogue'

const eligible = (player: PlayerState, round: number) =>
  !collectCardsAs(player, 'minor').length && readCardExtraData(player, CARD_ID, 'usedRound') !== round

const spend = (value: number): ActionFlow => ({
  type: 'leaf', sourceCard: CARD_ID, actionId: 'special-effect', params: { kind: 'set-extra-data', key: 'usedRound', value },
})

const pending = (value: string | null): ActionFlow => ({
  type: 'leaf', sourceCard: CARD_ID, actionId: 'special-effect', params: { kind: 'set-extra-data', key: 'pendingSpace', value },
})

const cardImpl = {
  listeners: [
    {
      id: CARD_ID + '-occupied', cardIds: [CARD_ID], actions: ['place-farmer'], phases: ['computeArgs'],
      handler: ({ player, state }) => {
        if (!eligible(player, state.round)) return
        return {
          sourceCard: CARD_ID, occupiedSpaceCost: spend(state.round),
          extraData: { settlesOccupiedSpaceCosts: true },
          extraOptions: state.actionSpaces.filter(s => !s.id.startsWith('meeting-place') && s.takenBy.length)
            .map(s => ({ value: OCCUPIED_SPACE_CHOICE_PREFIX + s.id, labelKey: s.nameKey, sourceCard: CARD_ID })),
        }
      },
    },
    {
      id: CARD_ID + '-spend', cardIds: [CARD_ID], actionSpaces: 'all', phases: ['before'], mandatory: true, requiresNewPlacement: true,
      handler: ctx => {
        const { space, state, player } = ctx
        if (!eligible(player, state.round) || space.id.startsWith('meeting-place') || space.takenBy.length < 2) return
        const other = otherOccupiedSpaceGrants(ctx, CARD_ID)
        if (other.some(grant => !grant.occupiedSpaceCost)) return
        return { sourceCard: CARD_ID, flow: other.length ? pending(space.id) : spend(state.round) }
      },
    },
    {
      id: CARD_ID + '-settle', cardIds: [CARD_ID], actionSpaces: 'all', phases: ['immediatelyAfter'], mandatory: true, requiresNewPlacement: true,
      handler: ctx => {
        if (readCardExtraData(ctx.player, CARD_ID, 'pendingSpace') !== ctx.space.id) return
        const costs = otherOccupiedSpaceGrants(ctx, CARD_ID).flatMap(grant => grant.occupiedSpaceCost ? [grant.occupiedSpaceCost] : [])
        const own = spend(ctx.state.round)
        const pay: ActionFlow = costs.length ? { type: 'xor', children: [...costs, own] } : own
        return { sourceCard: CARD_ID, flow: { type: 'seq', children: [pending(null), pay] } }
      },
    },
  ],
} satisfies CardImpl

export const G150_Rogue = defineOccupationCard({
  meta: {
    id: "G150_Rogue",
    name: "Rogue",
    deck: "G",
    number: 150,
    category: "ACTIONS_BOOSTER",
    desc: ["Once per Round, if you have no Minor Improvements in play, you can use an occupied action space (except __Meeting Place__)."],
    cost: {},
    players: "4+",
    implemented: true,
  },
  impl: cardImpl,
})

export const G150_Rogue_impl = G150_Rogue.impl
