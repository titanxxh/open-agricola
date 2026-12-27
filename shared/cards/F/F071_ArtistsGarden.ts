import { defineMinorCard } from '../card-source'
import { getLogicalFields } from '../helpers/card-field'
import { registerHarvestCountModifier } from '../../actions/helpers/harvest-count-registry'
import { readCardExtraData } from '../helpers/card-state'
import type { ActionFlow } from '../../contract/types'

const CARD_ID = 'F071_ArtistsGarden'

const select = (value: string): ActionFlow => ({
  type: 'leaf',
  actionId: 'special-effect',
  sourceCard: CARD_ID,
  params: { kind: 'set-extra-data', key: 'selected', value },
})

export const F071_ArtistsGarden = defineMinorCard({
  meta: {
    id: "F071_ArtistsGarden",
    name: "Artist's Garden",
    deck: "F",
    number: 71,
    category: "CROP_PROVIDER",
    desc: ["In the Returning Home Phase of each Round, you can harvest exactly 1 <FIELD>."],
    cost: {},
    vp: 1,
    prerequisite: "3 Occupations",
    occupationPrerequisites: { min: 3 },
    implemented: true,
  },
  impl: {
    effect: {
      id: CARD_ID,
      onReturnHome: (_s, player) => {
        const options = getLogicalFields(player)
          .filter(f => f.stacks.length)
          .map(f => ({
            value: f.id,
            labelKey: f.sourceCard ? 'cards.' + f.sourceCard + '.name' : 'ui.choicePreviewFieldAt',
            labelParams: { row: f.row + 1, col: f.col + 1 },
          }))
        if (options.length)
          return {
            type: 'leaf',
            actionId: 'emit-choice',
            sourceCard: CARD_ID,
            params: { options: [...options, { value: 'pass', labelKey: 'ui.interactionOptionalSkip' }] },
          }
      },
      resolveChoice: (_s, player, choice) => {
        if (!getLogicalFields(player).some(f => f.id === choice && f.stacks.length)) return
        return {
          type: 'seq',
          children: [
            select(choice),
            {
              type: 'leaf',
              actionId: 'reap',
              sourceCard: CARD_ID,
              actionContext: { fieldsOnly: true, trigger: { phase: 'returning-home' } },
            },
            select(''),
          ],
        }
      },
    },
  },
})

registerHarvestCountModifier(CARD_ID, ({ player, logicalField }) => {
  if (!player.minorPlayed?.includes(CARD_ID)) return
  const selected = readCardExtraData<string>(player, CARD_ID, 'selected')
  if (selected && logicalField?.id !== selected) return { override: 0 }
})
