import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { gainLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'F072_TuileriesGarden'

const cardImpl = {
  listeners: [{
    id: CARD_ID + '-farmland', cardIds: [CARD_ID], actionSpaces: ['farmland'],
    phases: ['immediatelyAfter'], mandatory: true,
    handler: () => ({
      sourceCard: CARD_ID,
      flow: {
        type: 'xor',
        children: ['grain', 'vegetable'].map(cropType => ({
          type: 'seq' as const, choiceLabelKey: 'resources.' + cropType,
          children: [
            gainLeaf(CARD_ID, { [cropType]: 1 }),
            {
              type: 'leaf' as const, actionId: 'sow', sourceCard: CARD_ID, optional: true,
              actionContext: { trueAction: false, cropType, minSelections: 1, maxSelections: 1, maxSeedSelections: 1, autoResolveSingleSelection: true },
            },
          ],
        })),
      },
    }),
  }],
} satisfies CardImpl

export const F072_TuileriesGarden = defineMinorCard({
  meta: {
    id: "F072_TuileriesGarden",
    name: "Tuileries Garden",
    deck: "F",
    number: 72,
    category: "CROP_PROVIDER",
    desc: ["Immediately after each time you use the __Farmland__ action space, you get your choice of 1 additional <GRAIN> or <VEGETABLE>, which you can immediately sow."],
    cost: { stone: 3, wood: 1 },
    vp: 1,
    prerequisite: "4 Occupations",
    occupationPrerequisites: { min: 4 },
    implemented: true,
  },
  impl: cardImpl,
})

export const F072_TuileriesGarden_impl = F072_TuileriesGarden.impl
