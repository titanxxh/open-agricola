import { defineMinorCard } from '../card-source'
import { canStartFencing, type FenceActionPolicy } from '../../actions/effects/fencing'
import { fallbackFenceSupplyCount } from '../../actions/helpers/fence-contributions'
import type { ActionFlow, FarmTilePosition, GameState, PlayerState } from '../../contract/types'
import { positionKey } from '../../domain/farmyard-geometry'
import { getOwnOrdinaryFenceCount, isOwnOrdinaryFenceSegment } from '../../domain/fence-segments'
import { reconstructionLayouts } from '../../domain/pasture-layouts'
import { PlayerBoard } from '../../domain/player-board'
import { getOwnOrdinaryFenceBuildLimit, getOwnOrdinaryFenceReserveCount } from '../../domain/supply-tokens'
import { collectLockedFarmTileKeys } from '../card-effects'
import { getMatchingListeners } from '../card-listeners'
import { getFarmyardFields } from '../helpers/card-field'
import type { CardImpl } from '../registry'

const CARD_ID = 'C001_Overhaul'

const withoutOwnFences = (player: PlayerState): PlayerState => ({
  ...player,
  fenceSegments: player.fenceSegments.filter(segment => !isOwnOrdinaryFenceSegment(segment, player.id)),
})

const rebuildPolicy = (count: number, buildLimit: number) => ({
  allowedSegmentTypes: ['fence'],
  sourcePolicy: 'ownOnly',
  segmentBounds: { fence: { min: count, max: Math.min(count + 3, buildLimit) } },
  costPolicy: { fence: { wood: 0 } },
  cancelPolicy: 'forbidCancel',
  preserveAnimalTotals: true,
} satisfies FenceActionPolicy)

const rebuildContext = (count: number, buildLimit: number) => ({
  trueAction: false,
  fencePolicy: rebuildPolicy(count, buildLimit),
})

const canRebuild = (player: PlayerState, state: GameState | undefined): boolean => {
  const original = player.fenceSegments.filter(segment => isOwnOrdinaryFenceSegment(segment, player.id))
  if (!original.length) return true
  if (!state) return false
  const razed = withoutOwnFences(player)
  const available = getOwnOrdinaryFenceReserveCount(razed) + fallbackFenceSupplyCount(razed)
  const policy = rebuildPolicy(original.length, Math.min(getOwnOrdinaryFenceBuildLimit(razed), available))
  const { min, max } = policy.segmentBounds.fence
  if (max < min) return false

  const { farmyard } = new PlayerBoard(razed, state)
  const lockedKeys = collectLockedFarmTileKeys(razed)
  const options = { ...policy, skipPayment: true }
  const valid = (edges: string[]) => farmyard.canBuildFence({ edges, options, lockedKeys }).ok
  if (valid(original.map(segment => segment.edge))) return true

  const used = new Set([...razed.roomTiles, ...getFarmyardFields(razed), ...razed.farmTerrain ?? []].map(positionKey))
  const isOpen = (tile: FarmTilePosition) => !used.has(positionKey(tile)) && !lockedKeys.has(positionKey(tile))
  for (const edges of reconstructionLayouts(razed, isOpen, min, max)) {
    if (valid(edges)) return true
  }
  return false
}

const rebuildFlow = (count: number, buildLimit: number): ActionFlow => ({
  type: 'seq',
  children: [
    {
      type: 'leaf',
      actionId: 'special-effect',
      sourceCard: CARD_ID,
      params: {
        kind: 'consume-fence',
        count,
        segmentType: 'fence',
        sourcePolicy: 'ownOnly',
      },
    },
    {
      type: 'leaf',
      actionId: 'fence',
      sourceCard: CARD_ID,
      actionContext: rebuildContext(count, buildLimit),
    },
  ],
})

const cardImpl = {
  prerequisiteCheck: canRebuild,
  listeners: [{
    id: 'C001-payable-rebuild',
    cardIds: [CARD_ID],
    zones: ['hand'],
    actions: ['improvement'],
    phases: ['isDoable'],
    handler: ({ choice, actionHooks, player, state, space }) => {
      if (choice !== CARD_ID || !actionHooks) return
      const count = getOwnOrdinaryFenceCount(player)
      if (!count) return
      const razed = withoutOwnFences(player)
      const actionContext = rebuildContext(count, getOwnOrdinaryFenceBuildLimit(razed))
      const costs = { actionHooks, state, player, space, actionContext, sourceCard: CARD_ID, actionId: 'fence', phase: 'computeCosts' as const }
      if (!actionHooks.hasMatching(costs) && !getMatchingListeners(costs).length) return
      for (let food = 0; food <= player.resources.food; food++) {
        const buyer = { ...razed, resources: { ...razed.resources, food } }
        const players = state.players.map(other => other.id === player.id ? buyer : other)
        if (canStartFencing(actionHooks, { ...state, players }, buyer, actionContext, { space, sourceCard: CARD_ID })) {
          return food ? { reserveResources: { food } } : undefined
        }
      }
      return { doable: false }
    },
  }],
  effect: {
    id: CARD_ID,
    onBuy: (_state, player) => {
      const fenceCount = getOwnOrdinaryFenceCount(player)
      if (fenceCount === 0) return undefined
      return rebuildFlow(fenceCount, getOwnOrdinaryFenceBuildLimit(player))
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const C001_Overhaul = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: 'Overhaul',
    deck: 'C',
    number: 1,
    category: 'FARM_PLANNER',
    desc: ['Immediately raze all of your <FENCE>, add up to 3 <FENCE> from your supply, and rebuild them. (You do not lose any animals during this.)'],
    cost: { wood: 1 },
    prerequisite: '2 Occupations',
    occupationPrerequisites: { min: 2 },
    passing: true,
  },
  impl: cardImpl,
})

export const C001_Overhaul_impl = C001_Overhaul.impl
