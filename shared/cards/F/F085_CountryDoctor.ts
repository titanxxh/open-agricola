import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { getLogicalFields } from '../helpers/card-field'
import { isCardFlagged } from '../helpers/card-state'
import { hasInactiveWorkerInSupply, familySize } from '../../domain/player'
import { getExtraRoomCapacity } from '../card-effects'

const CARD_ID = 'F085_CountryDoctor'

const cardImpl = {
  listeners: [{
    id: CARD_ID + '-waive', cardIds: [CARD_ID], actions: ['family-growth'], phases: ['computeReplace'], requiresTrueAction: true,
    handler: ctx => {
      const p = ctx.player
      if (ctx.actionContext?.skipRoomCheck || ctx.actionContext?.checkedReplaceAction || isCardFlagged(p, CARD_ID)) return
      if (p.rooms + getExtraRoomCapacity(p) > familySize(p) || !hasInactiveWorkerInSupply(p)) return
      if (getLogicalFields(p).filter(f => f.stacks.some(stack => stack.remaining > 0)).length < 3) return
      return { sourceCard: CARD_ID, decline: true, alternativeFlow: { type: 'seq', children: [
        { type: 'leaf', actionId: 'family-growth', sourceCard: CARD_ID, actionContext: { skipRoomCheck: true } },
        { type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID, params: { kind: 'set-flag', flag: true } },
      ] } }
    },
  }],
} satisfies CardImpl

export const F085_CountryDoctor = defineOccupationCard({
  meta: {
    id: "F085_CountryDoctor",
    name: "Country Doctor",
    deck: "F",
    number: 85,
    category: "FARM_PLANNER",
    desc: ["Once this game, if you have 3 planted <FIELD> when taking a __Family Growth__ action, you can take that action even without Room."],
    cost: {},
    players: "1+",
    implemented: true,
  },
  impl: cardImpl,
})

export const F085_CountryDoctor_impl = F085_CountryDoctor.impl
