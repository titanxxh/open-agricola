import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { buildSowFarmInteraction, getPermittedExtraSowableFields } from '../../domain/farmyard-interaction'
import { getLogicalFields } from '../helpers/card-field'

const CARD_ID = 'H161_Sowman'

const cardImpl = {
  listeners: [{
    id: CARD_ID + '-meeting', cardIds: [CARD_ID], scope: 'opponent',
    actionSpaces: ['meeting-place'], phases: ['before'], beforeAdmission: 'triggerOnly',
    handler: ({ ownerPlayer: owner }) => {
      if (!owner) return
      const cards = new Set(getLogicalFields(owner).filter(f => f.kind === 'card').map(f => f.sourceCard))
      const excludedFields = getPermittedExtraSowableFields(owner)
        .filter(f => !f.isField && !cards.has(f.sourceCard)).map(f => f.tile)
      const actionContext = { minSelections: 1, maxSelections: 1, trueAction: false, excludedFields, autoResolveSingleSelection: true }
      const farm = buildSowFarmInteraction(owner, actionContext)
      if (farm.farmType !== 'sow' || !farm.selectableFields.length) return
      return {
        sourceCard: CARD_ID,
        flow: { type: 'leaf', actionId: 'sow', sourceCard: CARD_ID, targetPlayerId: owner.id, optional: true, actionContext },
      }
    },
  }],
} satisfies CardImpl

export const H161_Sowman = defineOccupationCard({
  meta: {
    id: "H161_Sowman",
    name: "Sowman",
    deck: "H",
    number: 161,
    category: "CROP_PROVIDER",
    desc: ["Each time another player uses the __Meeting Place__ action space, you can sow Crops in exactly one <FIELD>."],
    cost: {},
    players: "4+",
    implemented: true,
  },
  impl: cardImpl,
})

export const H161_Sowman_impl = H161_Sowman.impl
