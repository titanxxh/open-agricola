import type { ActionDefinition, ActionFlow, ActionSpace, GameState, Resource } from '../contract/types'

type SpaceDefinition = Omit<ActionDefinition, 'roundAvailable' | 'gainPerRound'>
type HostedDefinition = SpaceDefinition & { hostCardId: string }

export type PlayerActionSpaceConfig = {
  /** The card ID */
  cardId: string
  /** Who can use this action space: 'all' = any player, 'owner' = only the player who played it */
  access: 'all' | 'owner'
  gainPerRound?: Partial<Resource>
  /**
   * Optional gate. If provided, the space is only created when this returns
   * true for the current game state. Use for cards whose action-space behavior
   * is conditional on player count or other game state.
   */
  shouldRegister?: (state: GameState) => boolean
} & (
  | { createDefinition: (ownerId: string) => SpaceDefinition; createDefinitions?: never }
  | { createDefinitions: (state: GameState, ownerId: string) => readonly HostedDefinition[]; createDefinition?: never }
)

const registry = new Map<string, PlayerActionSpaceConfig>()

export const registerPlayerActionSpace = (config: PlayerActionSpaceConfig) => {
  registry.set(config.cardId, config)
}

/** Legacy spaces use their card ID. Hosted spaces use the registration card ID and host card ID. */
export const getPlayerActionSpaceConfig = (spaceId: string) => {
  const separator = spaceId.indexOf(':')
  if (separator < 0) return registry.get(spaceId)
  const config = registry.get(spaceId.slice(0, separator))
  return config?.createDefinitions ? config : undefined
}

export const getRegisteredPlayerActionSpaceIds = (): readonly string[] => [...registry.keys()]

const emptyResources: Resource = {
  wood: 0,
  clay: 0,
  reed: 0,
  stone: 0,
  food: 0,
  grain: 0,
  vegetable: 0,
  sheep: 0,
  boar: 0,
  cattle: 0,
  begging: 0,
}

const buildSpace = (def: SpaceDefinition, config: PlayerActionSpaceConfig, ownerId: string): ActionSpace => {
  const plan = def.flowFactory
  return {
    ...def,
    flowFactory: plan && (context => {
      if (context.previewMode !== 'base') return plan(context)
      const actors = config.access === 'owner' ? context.state.players.filter(actor => actor.id === ownerId) : context.state.players
      return { type: 'xor', children: actors.flatMap(actor => {
        const flow = plan({ ...context, player: actor })
        return flow ? [{ ...flow, targetPlayerId: actor.id }] : []
      }) }
    }),
    roundAvailable: 1,
    gainPerRound: { ...config.gainPerRound },
    strictCanExecute: def.strictCanExecute ?? true,
    resources: { ...emptyResources },
    takenBy: [],
  }
}

export const createPlayerActionSpaces = (state: GameState): ActionSpace[] => {
  const spaces = new Map<string, ActionSpace>()
  for (const player of state.players) {
    for (const cardId of [...player.minorPlayed, ...player.occupationPlayed]) {
      const config = registry.get(cardId)
      if (!config || (config.shouldRegister && !config.shouldRegister(state))) continue
      if (config.createDefinition) {
        if (!spaces.has(cardId)) {
          const def = { ...config.createDefinition(player.id), id: cardId }
          spaces.set(cardId, buildSpace(def, config, player.id))
        }
        continue
      }
      for (const def of config.createDefinitions(state, player.id)) {
        if (def.id !== `${cardId}:${def.hostCardId}`) throw new Error(`Invalid hosted action space ID: ${def.id}`)
        if (!spaces.has(def.id)) spaces.set(def.id, { ...buildSpace(def, config, player.id), hostCardId: def.hostCardId, ownerId: player.id })
      }
    }
  }
  return [...spaces.values()]
}

/** The same pure plan drives runtime effects and recursive descriptions. */
export const definePlayerActionSpaceFlow = (definition: Omit<ActionDefinition, 'roundAvailable' | 'gainPerRound' | 'execute' | 'flowFactory'> & {
  flowFactory: (context: Parameters<NonNullable<ActionDefinition['flowFactory']>>[0]) => ActionFlow
}): Omit<ActionDefinition, 'roundAvailable' | 'gainPerRound'> => {
  const bindSpace = (flow: ActionFlow): ActionFlow => flow.type === 'leaf' ? {
    ...flow,
    actionContext: {
      targetSpaceId: definition.id,
      ...(flow.actionId === 'gain' && !flow.params?.recipientPlayerId && !flow.params?.recipientMode && !flow.params?.payerId
        ? { sourceLocation: { kind: 'actionSpace', spaceId: definition.id } } : {}),
      ...flow.actionContext,
    },
  } : { ...flow, children: flow.children.map(bindSpace) }
  const flowFactory: typeof definition.flowFactory = context => bindSpace(definition.flowFactory(context))
  return { ...definition, flowFactory, execute: context => ({ type: 'flow', flow: flowFactory(context) }) }
}
