import { defineMinorCard } from '../../card-source'
import { villageSchoolImpl } from '../../helpers/village-school'

const CARD_ID = 'CWM112_VillageSchool'

export const CWM112_VillageSchool = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: 'Village School',
    deck: 'CWM',
    number: 112,
    cost: { stone: 1, reed: 1 },
    vp: 1,
    prerequisite: '1 Occupation',
    occupationPrerequisites: { min: 1 },
    desc: [
      'Once per turn, you may discard 1 hand card when paying a cost to pay 1 less building resource of your choice. This limit covers all payments during the same person’s action.',
    ],
    artUrl: 'assets/classic/CWM/CWM112.png',
    implemented: true,
  },
  impl: villageSchoolImpl(CARD_ID),
})

export const CWM112_VillageSchool_impl = CWM112_VillageSchool.impl
