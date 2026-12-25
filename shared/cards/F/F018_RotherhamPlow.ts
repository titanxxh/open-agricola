import { defineMinorCard } from '../card-source'
import { getPlowableTiles } from '../../actions/effects/plow'
import { createEventQuery } from '../../events/query'

const CARD_ID = 'F018_RotherhamPlow'

export const F018_RotherhamPlow = defineMinorCard({
  meta: {
    id: "F018_RotherhamPlow",
    name: "Rotherham Plow",
    deck: "F",
    number: 18,
    category: "FARM_PLANNER",
    desc: ["Each time you use the __Farmland__ action space, you can plow 1 additional <FIELD> if you place it such that it is neither orthogonally nor diagonally adjacent to the first."],
    cost: { wood: 2 },
    prerequisite: "1 Occupation",
    occupationPrerequisites: { min: 1 },
    implemented: true,
  },
  impl: {
    listeners: [
      {
        id: CARD_ID + '-plow',
        cardIds: [CARD_ID],
        actionSpaces: ['farmland'],
        phases: ['after'],
        handler: ctx => {
          const pos = createEventQuery(ctx.actionEvents ?? [])
            .filter('farm.fieldPlowed')
            .flatMap(({ fields }) => fields)
            .find(field => field.playerId === ctx.player.id)
          if (!pos) return
          const allowedTiles = getPlowableTiles(ctx.player).filter(
            t => Math.abs(t.row - pos.row) > 1 || Math.abs(t.col - pos.col) > 1,
          )
          if (allowedTiles.length)
            return {
              flow: {
                type: 'leaf',
                actionId: 'plow',
                sourceCard: CARD_ID,
                optional: true,
                actionContext: { allowedTiles },
              },
            }
        },
      },
    ],
  },
})
