import { defineMinorCard } from '../card-source'
import type { CardListenerContext, CardListenerRegistration } from '../card-listeners'
import type { ActionHookPhase, ActionHookResult } from '../../actions/hooks'
import type { CardImpl } from '../registry'
import type { PlayerState } from '../../contract/types'
import { selectionAction } from '../../actions/effects/internal/selection'
import { registerAdHocAction } from '../../actions/helpers/ad-hoc-action-registry'
import { positionKey } from '../../domain/farm'
import { planTerrainOperation } from '../../moor/farm-terrain'
import { buildTerrainSelectionLeaf, getTerrainTiles } from '../../moor/terrain-flow'

const CARD_ID = 'M040_MoorFire'
const CONVERT = 'card_' + CARD_ID + '_convert'

const soleMoor = (player: PlayerState) => {
  const moors = getTerrainTiles(player, 'moor')
  if (moors.length !== 1) return
  const plan = planTerrainOperation(player, { mode: 'replace-with-field', fromKind: 'moor', positions: moors })
  if (plan.ok) return moors[0]
}

registerAdHocAction({
  id: CONVERT,
  nameKey: 'actions.selection.name',
  descriptionKey: 'actions.selection.description',
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: (_state, player) => !!soleMoor(player),
  previewEffect: context => selectionAction.previewEffect?.(context),
  execute: context => {
    const tile = soleMoor(context.player)
    if (!tile) return { type: 'fail', errorKey: 'log.actionNotAvailable' }
    return selectionAction.resolveChoice!(context, 'confirm', { positions: [positionKey(tile)] })
  },
})

const anytimeListener: CardListenerRegistration = {
  id: 'M040-moor-fire-anytime',
  cardIds: [CARD_ID],
  actions: ['anytime'],
  phases: ['anytime' as ActionHookPhase],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    const tile = soleMoor(context.player)
    if (!tile) return
    const selection = buildTerrainSelectionLeaf({
      sourceCard: CARD_ID, mode: 'replace-with-field', fromKind: 'moor', selectableTiles: [tile],
    })
    return {
      flow: { ...selection, actionId: CONVERT },
      sourceCard: CARD_ID,
    }
  },
}

const cardImpl = {
  prerequisiteCheck: (player) => getTerrainTiles(player, 'moor').length >= 2,
  listeners: [anytimeListener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const M040_MoorFire = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Moor Fire",
    deck: "M",
    number: 40,
    category: "FARM_PLANNER",
    desc: [
        "Once you only have 1 remaining <MOOR>, at any time, you can exchange it for 1 <FIELD> tile."
    ],
    cost: {},
    prerequisite: "2 Moors",
    implemented: true,
    requiresFarmersOfTheMoor: true,
  },
  impl: cardImpl,
})

export const M040_MoorFire_impl = M040_MoorFire.impl
