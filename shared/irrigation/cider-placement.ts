import { buildPayChild } from '../actions/helpers/pay-child'
import { COLLECTABLE_RESOURCE_KEYS } from '../contract/resource-keys'
import type { ActionChoiceOption, ActionFlow, ActionSpace, GameState, PlayerState } from '../contract/types'

const CLOSED_TO_CIDER: ReadonlySet<string> = new Set([
  'meeting-place',
  'meeting-place-solo',
  'wish-children',
  'urgent-wish-children',
  'modest-wish-children-56',
])

export const personToDrinkWith = (space: ActionSpace): string | undefined => {
  const [person, ...others] = space.takenBy
  return person && !person.synthetic && others.length === 0 && !CLOSED_TO_CIDER.has(space.id) ? person.playerId : undefined
}

export const canDrinkOnSpace = (state: GameState, player: PlayerState, space: ActionSpace): boolean =>
  state.enableIrrigation === true && (player.resources.cider ?? 0) > 0 && personToDrinkWith(space) !== undefined

export const withPrintedGoods = (state: GameState, space: ActionSpace): { state: GameState; space: ActionSpace } => {
  const resources = { ...space.resources }
  for (const key of COLLECTABLE_RESOURCE_KEYS) resources[key] = (resources[key] ?? 0) + (space.gainPerRound[key] ?? 0)
  const stocked = { ...space, resources }
  return {
    state: { ...state, actionSpaces: state.actionSpaces.map(entry => entry === space ? stocked : entry) },
    space: stocked,
  }
}

export const ciderPlacementOption = (space: ActionSpace): ActionChoiceOption => ({
  value: space.id,
  labelKey: 'ui.interactionDrinkOnSpace',
  labelParams: { actionNameKey: space.nameKey },
})

const drawMinor = (targetPlayerId: string): ActionFlow => ({
  type: 'leaf',
  actionId: 'draw-ordinary-cards',
  targetPlayerId,
  actionContext: { cardType: 'minor', count: 1 },
})

export const playersDrawingAt = (state: GameState, player: PlayerState, friendId: string): string[] =>
  [...new Set([player.id, friendId])].slice(0, state.ordinaryCardDecks.minor.length)

export const drinkFlows = (drawingPlayerIds: readonly string[], spaceId: string): ActionFlow[] => [
  buildPayChild({ cost: { cider: 1 }, sourceActionId: spaceId }),
  ...drawingPlayerIds.map(drawMinor),
]
