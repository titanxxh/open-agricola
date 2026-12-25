import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { validatePlowSelection } from '../../domain/farmyard'
import { getPlowableTiles } from '../../actions/effects/plow'
import { canStartFencing } from '../../actions/effects/fencing'
import { collectLockedFarmTileKeys } from '../card-effects'

const CARD_ID = 'G088_DuskWorker'

const policy = {
  pastureBounds: { changedPastures: { min: 1 } },
  segmentBounds: { total: { min: 1, max: 2 } }, costPolicy: { fence: { wood: 0 } }, cancelPolicy: 'forbidCancel',
}

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (state, player, _payment, ctx) => {
      const locked = collectLockedFarmTileKeys(player)
      const actionContext = { trueAction: false, fencePolicy: policy }
      const allowedTiles = getPlowableTiles(player).filter(tile => {
        const plow = validatePlowSelection(player, tile, locked)
        if (!plow.ok) return false
        const preview = { ...state, players: state.players.map(p => p.id === player.id ? plow.player : p) }
        return canStartFencing(ctx?.actionHooks, preview, plow.player, undefined, actionContext, { sourceCard: CARD_ID })
      })
      if (!allowedTiles.length) return
      return {
        type: 'seq', optional: true, children: [
          { type: 'leaf', actionId: 'plow', sourceCard: CARD_ID, actionContext: { allowedTiles, trueAction: false } },
          { type: 'leaf', actionId: 'fence', sourceCard: CARD_ID, actionContext },
        ],
      }
    },
  },
} satisfies CardImpl

export const G088_DuskWorker = defineOccupationCard({
  meta: {
    id: "G088_DuskWorker",
    name: "Dusk Worker",
    deck: "G",
    number: 88,
    category: "FARM_PLANNER",
    desc: ["When you play this card, you can immediately plow 1 <FIELD> and build 1 or 2 <FENCE> at no cost. (You must build at least 1 <FENCE>.)"],
    cost: {},
    players: "1+",
    implemented: true,
  },
  impl: cardImpl,
})

export const G088_DuskWorker_impl = G088_DuskWorker.impl
