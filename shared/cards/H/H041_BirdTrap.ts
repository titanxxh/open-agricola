import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import type { ActionFlow } from '../../contract/types'
import { getLogicalFields } from '../helpers/card-field'
import { gainLeaf } from '../helpers/pay-gain-node'
import { readCardExtraData } from '../helpers/card-state'
import { computeHarvestCount, registerHarvestCountModifier } from '../../actions/helpers/harvest-count-registry'

const CARD_ID = 'H041_BirdTrap'

registerHarvestCountModifier(CARD_ID, ({ state, player, logicalField }) => {
  if (state.roundPhase !== 'field' || !player.minorPlayed.includes(CARD_ID) || !logicalField) return
  const choice = readCardExtraData<{ round: number; field: string }>(player, CARD_ID, 'harvest')
  if (choice?.round === state.round && choice.field === logicalField.id) return { delta: 1, sources: [CARD_ID] }
})

const cardImpl = {
  prerequisiteCheck: p => getLogicalFields(p).some(f => f.stacks.some(stack => stack.kind === 'grain' && stack.remaining > 0)),
  effect: {
    id: CARD_ID,
    onHarvestFieldPhase: (s, p) => {
      const children = getLogicalFields(p).filter(logicalField => {
        const { row, col, stacks, kind, slots } = logicalField
        const field = { row, col, stacks: stacks.map(stack => ({ ...stack })) }
        const base = kind === 'card' ? slots.filter(slot => slot.stack !== null).length : 1
        const count = (baseCount: number) => computeHarvestCount(s, p, field, { baseCount, logicalField }).count
        return count(base + 1) > count(base)
      })
        .map((f): ActionFlow => ({
          type: 'leaf', sourceCard: CARD_ID, actionId: 'special-effect',
          choiceLabelKey: f.sourceCard ? 'cards.' + f.sourceCard + '.name' : 'ui.choicePreviewFieldAt',
          choiceLabelParams: { row: f.row + 1, col: f.col + 1 },
          params: { kind: 'set-extra-data', key: 'harvest', value: { round: s.round, field: f.id } },
        }))
      const food = gainLeaf(CARD_ID, { food: 1 })
      if (!children.length) return food
      return { type: 'seq', children: [
        food, children.length === 1 ? { ...children[0]!, optional: true } : { type: 'xor', optional: true, children },
      ] }
    },
  },
} satisfies CardImpl

export const H041_BirdTrap = defineMinorCard({
  meta: {
    id: "H041_BirdTrap",
    name: "Bird Trap",
    deck: "H",
    number: 41,
    category: "GOODS_PROVIDER",
    desc: ["In the Field Phase of each Harvest, you get 1 <FOOD> and you can harvest 1 additional Good from exactly 1 <FIELD> of your choice."],
    cost: { wood: 1 },
    prerequisite: "1 Grain Field",
    implemented: true,
  },
  impl: cardImpl,
})

export const H041_BirdTrap_impl = H041_BirdTrap.impl
