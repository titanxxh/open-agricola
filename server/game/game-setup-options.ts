import type { InitialStateOptions } from '../../shared/session/state-constants.ts'
import type { SoloCreationConfiguration, SoloHandMode } from '../../shared/contract/game-creation'
import { isMoorBalanceRulesEnabled } from '../../shared/contract/game-variants'
import { IRRIGATION_ENABLED } from '../../shared/contract/irrigation'
import { parseCardEditionChoice, type CardEditionChoice } from '../../shared/session/card-edition-admission'
import { chosenRevisedDeckIds } from '../../shared/session/revised-deal-pool'
import { parseTeamConfiguration, type TeamConfiguration } from '../../shared/contract/team'

export type DraftSetupOptions = { draftMode: 'simultaneous'; draftPoolSize: number }

export type GameSetupRequest = CardEditionChoice & {
  deckIds?: string[]
  teamConfig?: TeamConfiguration
  playerCount: number
  soloHandMode?: SoloHandMode
  enableCommunityDeck: boolean
  enableParentCards: boolean
  draftParents: boolean | undefined
  enableThroughTheSeasons: boolean
  enableFarmersOfTheMoor: boolean
  enableMoorBalanceRules: boolean
  allowIncompleteFarmersOfTheMoorMinorDeal: boolean
  enableIrrigation: boolean
  enableSnakeOpening: boolean
  draft: DraftSetupOptions | null
  hotseat: boolean
}

export const PLAYER_COUNT_MIN = 1
export const PLAYER_COUNT_MAX = 6

export const clampPlayerCount = (value: unknown): number => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 2
  return Math.min(Math.max(PLAYER_COUNT_MIN, Math.floor(value)), PLAYER_COUNT_MAX)
}

export const asSetupPayload = (parsed: unknown): Record<string, unknown> =>
  parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
    ? parsed as Record<string, unknown>
    : {}

type GameSetupPermissions = { allowTeamRooms?: boolean }

export const parseGameSetupRequest = (
  raw: Record<string, unknown>,
  draft: DraftSetupOptions | null,
  irrigationEnabled: boolean = IRRIGATION_ENABLED,
  permissions: GameSetupPermissions = {},
): GameSetupRequest => {
  assertSupportedGameConfiguration(raw, permissions)
  if (raw.enableIrrigation === true && !irrigationEnabled) throw new Error('Irrigation games are not available')
  const teamConfig = parseTeamConfiguration(raw.teamConfig, clampPlayerCount(raw.maxPlayers ?? raw.playerCount))
  if (teamConfig && raw.hotseat === true) throw new Error('Team games do not support hotseat')
  const cardEdition = parseCardEditionChoice(raw)
  const deckIds = cardEdition.cardEdition === 'classic' || !Array.isArray(raw.deckIds) ? undefined : chosenRevisedDeckIds(raw.deckIds)
  return {
    ...cardEdition,
    ...(deckIds ? { deckIds } : {}),
    ...(teamConfig ? { teamConfig } : {}),
    playerCount: clampPlayerCount(raw.maxPlayers ?? raw.playerCount),
    ...(clampPlayerCount(raw.maxPlayers ?? raw.playerCount) === 1
      ? { soloHandMode: raw.soloHandMode === 'choose-7' ? 'choose-7' : 'random' } : {}),
    enableCommunityDeck: raw.enableCommunityDeck === true,
    enableParentCards: raw.enableParentCards === true,
    draftParents: raw.draftParents === false ? false : undefined,
    enableThroughTheSeasons: raw.enableThroughTheSeasons === true,
    enableFarmersOfTheMoor: raw.enableFarmersOfTheMoor === true,
    enableMoorBalanceRules: isMoorBalanceRulesEnabled(raw),
    allowIncompleteFarmersOfTheMoorMinorDeal: raw.allowIncompleteFarmersOfTheMoorMinorDeal === true,
    enableIrrigation: raw.enableIrrigation === true,
    enableSnakeOpening: raw.enableSnakeOpening === true,
    draft,
    hotseat: raw.hotseat === true,
  }
}

export const buildInitialStateOptions = (request: GameSetupRequest): InitialStateOptions => ({
  playerCount: request.playerCount,
  ...(request.cardEdition === 'classic' ? { cardEdition: 'classic', classicDeckIds: request.classicDeckIds } : {}),
  ...(request.deckIds ? { deckIds: request.deckIds } : {}),
  ...(request.teamConfig ? { teamConfig: request.teamConfig } : {}),
  ...(request.soloHandMode ? { soloHandMode: request.soloHandMode } : {}),
  enableCommunityDeck: request.enableCommunityDeck,
  enableParentCards: request.enableParentCards,
  ...(request.draftParents === false ? { draftParents: false } : {}),
  enableThroughTheSeasons: request.enableThroughTheSeasons,
  enableFarmersOfTheMoor: request.enableFarmersOfTheMoor,
  enableMoorBalanceRules: isMoorBalanceRulesEnabled(request),
  allowIncompleteFarmersOfTheMoorMinorDeal: request.allowIncompleteFarmersOfTheMoorMinorDeal,
  ...(request.enableIrrigation ? { enableIrrigation: true } : {}),
  enableSnakeOpening: request.enableSnakeOpening,
  ...(request.draft
    ? { draftMode: request.draft.draftMode, draftPoolSize: request.draft.draftPoolSize }
    : {}),
})

export const soloCreationConfiguration = (setup: GameSetupRequest, customCardIds: string[]): SoloCreationConfiguration => ({
  kind: 'standard-solo', maxPlayers: 1, soloHandMode: setup.soloHandMode ?? 'random',
  enableCommunityDeck: setup.enableCommunityDeck,
  customCardIds: [...new Set(customCardIds)].sort(),
  officialCardPool: 'default-implemented-A-E',
  ...(setup.deckIds ? { deckIds: setup.deckIds } : {}),
  enableParentCards: setup.enableParentCards,
  draftParents: setup.draftParents !== false,
  enableThroughTheSeasons: setup.enableThroughTheSeasons,
  enableFarmersOfTheMoor: setup.enableFarmersOfTheMoor,
  enableMoorBalanceRules: isMoorBalanceRulesEnabled(setup),
  ...(setup.enableIrrigation ? { enableIrrigation: true } : {}),
})

export const WORKSHOP_CARDS_UNAVAILABLE = 'Workshop cards join games only after they are merged and released as community cards'

export const resolveCustomCardDbIds = (raw: Record<string, unknown>): string[] => {
  if (Array.isArray(raw.customCardIds) && raw.customCardIds.length > 0) throw new Error(WORKSHOP_CARDS_UNAVAILABLE)
  return []
}

export const assertSupportedGameConfiguration = (raw: object, permissions: GameSetupPermissions = {}): void => {
  if (['team', 'multihand', 'cooperationRules'].some(key => Object.hasOwn(raw, key))
    || Object.hasOwn(raw, 'teamConfig') && !permissions.allowTeamRooms) {
    throw new Error('Unsupported game configuration')
  }
}

export const assertSupportedLoadedState = (raw: unknown): void => {
  if (!raw || typeof raw !== 'object') return
  assertSupportedGameConfiguration(raw)
  if ('state' in raw && raw.state && typeof raw.state === 'object') assertSupportedGameConfiguration(raw.state)
}
