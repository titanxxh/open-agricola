import { defineMinorCard } from '../card-source'
import { countFieldTileGroups } from '../../domain/field-tiles'
import { getFarmyardFields } from '../helpers/card-field'
import type { CardImpl } from '../registry'

const CARD_ID = 'W057_SurveyorsChain'

const cardImpl = {
  prerequisiteCheck: player => getFarmyardFields(player).length >= 1,
  effect: {
    id: CARD_ID,
    getRuleContributions: () => ({ fieldTileRules: { wateredTilesStandAlone: true } }),
    computeBonusScore: (_state, player) => countFieldTileGroups(getFarmyardFields(player)),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W057_SurveyorsChain = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Surveyor's Chain",
    deck: "W",
    number: 57,
    category: "FARM_PLANNER",
    desc: ["Your <FIELD> tiles no longer need to be adjacent if they have access to water. During scoring, you get 1 <SCORE> for each separate group of <FIELD> tiles."],
    cost: { clay: 1 },
    extraVp: true,
    prerequisite: "1 Field tile",
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W057_SurveyorsChain_impl = W057_SurveyorsChain.impl
