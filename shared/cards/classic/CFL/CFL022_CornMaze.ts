import type { PlayerState } from '../../../contract/types'
import { positionKey } from '../../../domain/farmyard-geometry'
import { fieldHasCrop } from '../../../domain/field'
import { defineMinorCard } from '../../card-source'
import { getFarmyardFields, getLogicalFields, type LogicalField } from '../../helpers/card-field'
import { gainLeaf } from '../../helpers/pay-gain-node'

const CARD_ID = 'CFL022_CornMaze'
const hasGrain = ({ row, col, stacks }: LogicalField) => fieldHasCrop({ row, col, stacks: [...stacks] }, 'grain')

function hasGrainSquare(player: PlayerState) {
  const fields = getFarmyardFields(player).filter(hasGrain)
  const tiles = new Set(fields.map(positionKey))
  return fields.some(({ row, col }) =>
    tiles.has(positionKey({ row, col: col + 1 }))
    && tiles.has(positionKey({ row: row + 1, col }))
    && tiles.has(positionKey({ row: row + 1, col: col + 1 })))
}

export const CFL022_CornMaze = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: 'Corn Maze',
    deck: 'CFL',
    number: 22,
    cost: { food: 2 },
    vp: 0,
    prerequisite: '2 grain fields',
    forbidsHarvestFieldPhaseSkip: true,
    desc: ['At the start of each round, you receive 1 <WOOD> and 1 <REED> if you have 4 <GRAIN> <FIELD> arranged 2×2. (In the field phase of each harvest, you may not skip harvesting.)'],
    rules: ['If you take part in a harvest, you must carry out its field phase. You can still use an effect that lets you skip the entire harvest.'],
    implemented: true,
    artUrl: 'assets/classic/CFL/CFL022.png',
  },
  impl: {
    prerequisiteCheck: player => getLogicalFields(player).filter(hasGrain).length >= 2,
    effect: {
      id: CARD_ID,
      stageEligibility: { onRoundStart: (_state, player) => hasGrainSquare(player) },
      onRoundStart: (_state, player, ctx) => {
        if (!ctx?.roundPreparation && !hasGrainSquare(player)) return
        return gainLeaf(CARD_ID, { wood: 1, reed: 1 })
      },
    },
  },
})
