import { getPlowableTiles } from '../../actions/effects/plow'
import type { PlayerState } from '../../contract/types'
import { validatePlowSelection } from '../../domain/farmyard'
import { collectLockedFarmTileKeys } from '../card-effects'
import { defineMinorCard } from '../card-source'
import { isCardFlagged } from '../helpers/card-state'
import type { CardImpl } from '../registry'

const CARD_ID = 'F020_IronPlow'

const canPlowTwoFields = (player: PlayerState): boolean => {
  const locked = collectLockedFarmTileKeys(player)
  return getPlowableTiles(player).some(tile => {
    const first = validatePlowSelection(player, tile, locked)
    return first.ok && getPlowableTiles(first.player).length > 0
  })
}

const isFarmlandSpaceBodyPlow = (actionContext: Record<string, unknown> | undefined): boolean => {
  if (actionContext?.checkedReplaceAction === true) return false
  const origin = actionContext?.sourceLocation as { kind?: unknown; spaceId?: unknown } | undefined
  return origin?.kind === 'actionSpace' && origin.spaceId === 'farmland'
}

const cardImpl = {
  listeners: [
    {
      id: `${CARD_ID}-replace-plow`,
      cardIds: [CARD_ID],
      actions: ['plow'],
      phases: ['computeReplace'],
      handler: context => {
        if (!isFarmlandSpaceBodyPlow(context.actionContext)) return
        if (isCardFlagged(context.player, CARD_ID)) return
        if (!canPlowTwoFields(context.player)) return
        return {
          decline: true,
          sourceCard: CARD_ID,
          alternativeFlow: {
            type: 'seq',
            choiceLabelKey: `cards.${CARD_ID}.name`,
            children: [
              {
                type: 'leaf',
                actionId: 'special-effect',
                sourceCard: CARD_ID,
                params: { kind: 'set-flag', flag: true },
              },
              { type: 'leaf', actionId: 'plow', sourceCard: CARD_ID },
              { type: 'leaf', actionId: 'plow', sourceCard: CARD_ID },
              { type: 'leaf', actionId: 'sow', sourceCard: CARD_ID, optional: true },
            ],
          },
        }
      },
    },
  ],
} satisfies CardImpl

export const F020_IronPlow = defineMinorCard({
  meta: {
    id: "F020_IronPlow",
    name: "Iron Plow",
    deck: "F",
    number: 20,
    category: "FARM_PLANNER",
    desc: ["Once this game, when you use the __Farmland__ action space, you can plow 2 <FIELD> instead of 1 and take a __Sow__ action afterward."],
    cost: { stone: 1, wood: 1 },
    implemented: true,
  },
  impl: cardImpl,
})
