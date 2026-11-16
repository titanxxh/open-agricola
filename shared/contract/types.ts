import type { CardInfoboxPart } from './card-state'
import type { FieldCrop } from './field-crops'
import type { MarketplaceRequest } from './marketplace'
import type { MoorCompletionFrame } from '../moor/completion-types'
import type { AnytimeActivation } from './anytime-activation'
import type { PersonUseReceipt } from './person-use'
import type { ActionHookRegistry } from '../actions/hooks'
import type { RuleOperationPreview } from './rule-operation-previews'
import type { PromptKey } from './prompt-keys'
import type { EventSink, GameEvent, PublicEventArchivePacket } from './events'
import type { PrivateGameEvent } from './private-events'
import type { FatherParentCardId, MotherParentCardId } from '../parents/types'
import type { ThroughTheSeasonsState } from '../seasons/types'
import type { FarmersOfTheMoorState, FarmTerrainTile, MoorSoloChoice } from '../moor/types'
import type { AnimalKey } from './animals'
import type { SeasonalAdjustment } from './seasonal-adjustments'
import type { SoloHandMode } from './game-creation'
import type { CardEdition } from './card-edition'
import type { SoloHandSelectionState, SoloHandSelectionGroup } from './solo-hand-selection'

export type Resource = {
  wood: number
  clay: number
  reed: number
  stone: number
  food: number
  grain: number
  vegetable: number
  sheep: number
  boar: number
  cattle: number
  horse?: number
  fuel?: number
  fruit?: number
  cider?: number
  begging: number
}

export type SupplyTokenKey = 'fence' | 'stable'
export type SupplyTokenCounts = Partial<Record<SupplyTokenKey, number>>
export type PaymentResource = Resource & Record<SupplyTokenKey, number>
export type CardProvidedPaymentResourceKey = `${string}:${string}`
export type PaymentResourceKey = keyof PaymentResource | CardProvidedPaymentResourceKey
export type PaymentResourceMap = Partial<Record<PaymentResourceKey, number>>
export type FutureMeepleResourceMap = Partial<Resource> & {
  field?: number
  stable?: number
  fence?: number
  forest?: number
  moor?: number
}

export type PseudoResourceMap = {
  occupation?: number
  field?: number
  roomWood?: number
  roomClay?: number
  roomStone?: number
  stable?: number
}

export type CardStatGained = Partial<Resource> & PseudoResourceMap

export type ResourceKey = keyof Resource

export type ResourceReserve = {
  resources: readonly ResourceKey[]
  minimum: number
}

export type OrdinaryCardType = 'occupation' | 'minor'

export type OrdinaryCardDecks = {
  occupation: string[]
  minor: string[]
}

export type OrdinaryCardDrawChoice = {
  id: string
  playerId: string
  cardType: OrdinaryCardType
  candidates: string[]
  sourceCard?: string
  sourceActionId?: string
}

export type CardProvidedPaymentResourceCover = {
  resource: ResourceKey
  costAmount: number
  paymentAmount: number
}

export type CardProvidedPaymentResourceConsume =
  | { type: 'actionSpace'; spaceId: string; resource: ResourceKey }
  | { type: 'cardCounter'; playerId: string; cardId: string; resource: ResourceKey }

export type CardProvidedPaymentResourceProvider = {
  key: CardProvidedPaymentResourceKey
  sourceCard: string
  available: number
  covers: CardProvidedPaymentResourceCover[]
  consume: CardProvidedPaymentResourceConsume
}

export type PaymentResourceCoverUsage = {
  paymentResource: CardProvidedPaymentResourceKey
  costResource: ResourceKey
  paymentAmount: number
  costAmount: number
}

export type ExactCost = Partial<Resource> & {
  max?: number
}

export type TradeSideEffect =
  | { type: 'drainSpace'; spaceId: string; resource: ResourceKey }
  | { type: 'bonusVp'; amount: number }
  | { type: 'pushExtraDataValue'; sourceCard: string; key: string; value: string }

export type Trade = {
  from: Partial<Resource>
  to: Partial<Resource>
  fromFarmyard?: boolean
  blockedAnytimeInteractionKinds?: InteractionRequest['kind'][]
  max?: number
  scope?: 'action' | 'unit'
  groupId?: string
  groupMin?: number
  groupMax?: number
  replaceUpTo?: boolean
  replaceAll?: boolean
  minCost?: Partial<Resource>
  maxCost?: Partial<Resource>
  source?: string
  sourceId?: string
  sideEffect?: TradeSideEffect
  unitPrice?: Partial<Resource>
}

export type BonusChoice = {
  discount: Partial<Resource>
  capDiscountAtCost?: boolean
  trackChoiceIndex?: boolean
  choiceAffectsState?: boolean
  sources?: string[]
  conditions?: Record<string, number>
  minCost?: Partial<Resource>
  maxCost?: Partial<Resource>
}

export type Bonus = {
  discount?: Partial<Resource>
  choices?: BonusChoice[]
  capDiscountAtCost?: boolean
  trackChoiceIndex?: boolean
  choiceAffectsState?: boolean
  optional?: boolean
  sources?: string[]
  conditions?: Record<string, number>
  minCost?: Partial<Resource>
  maxCost?: Partial<Resource>
}

export type CostModifierType = 'construct' | 'renovation' | 'occupation' | 'fencing' | 'stables' | 'plow' | 'major-improvement' | 'minor-improvement'

export type TradeModifier = {
  type: 'trade'
  cardId: string
  appliesTo: CostModifierType[]
  from: Partial<Resource>
  to: Partial<Resource>
  max?: number
  scope?: 'action' | 'unit'
  groupId?: string
  groupMin?: number
  groupMax?: number
  replaceUpTo?: boolean
  replaceAll?: boolean
  minCost?: Partial<Resource>
  maxCost?: Partial<Resource>
  conditions?: Record<string, number>
  unitPrice?: Partial<Resource>
}

export type BonusModifier = {
  type: 'bonus'
  cardId: string
  appliesTo: CostModifierType[]
  discount?: Partial<Resource>
  choices?: BonusChoice[]
  capDiscountAtCost?: boolean
  trackChoiceIndex?: boolean
  choiceAffectsState?: boolean
  optional?: boolean
  conditions?: Record<string, number>
  minCost?: Partial<Resource>
  maxCost?: Partial<Resource>
}

export type CostResourceRemovalModifier = {
  type: 'remove-resource'
  cardId: string
  appliesTo: CostModifierType[]
  resources: ResourceKey[]
}

export type AppliedCostResourceRemoval = {
  resource: ResourceKey
  sourceCard: string
  savedByFee: number[]
}

export type CostModifier = TradeModifier | BonusModifier | CostResourceRemovalModifier

export type ComplexCost = {
  fee?: PaymentResourceMap
  fees?: PaymentResourceMap[]
  feeIdentities?: number[]
  unitFee?: PaymentResourceMap
  roomMaterial?: PlayerState['houseType']
  unitPriceIncrease?: PaymentResourceMap
  unitPriceAlternatives?: boolean
  nb?: number
  trades?: Trade[]
  paymentResourceProviders?: CardProvidedPaymentResourceProvider[]
  paymentBudget?: PaymentResourceMap
  minimumResourcesPaid?: PaymentResourceMap
  protectedFee?: Partial<Resource>
  resourceReserve?: ResourceReserve
  cards?: { type: string; list: string[]; cost?: PaymentResourceMap; required?: boolean }
  returnInstead?: ReturnInsteadOfCost[]
  bonuses?: Bonus[]
  costResourceRemovals?: AppliedCostResourceRemoval[]
}

export type ReturnInsteadOfCost = { sourceCard: string; cardIds: string[] }

export type CostAttribution = {
  saved?: PaymentResourceMap
  paid?: PaymentResourceMap
}

export type TradeUsage = {
  trade: Trade
  times: number
  costAttribution?: CostAttribution
}

export type CostAttributionBySource = Record<string, CostAttribution>

export type CardCostCandidateMetadata = {
  originalFeeIndex: number
  sources: string[]
  costAttribution?: CostAttributionBySource
  seasonalAdjustments?: SeasonalAdjustment[]
}

export type CardCostCandidate = CardCostCandidateMetadata & {
  resources: PaymentResourceMap
}

export type ActionCostAttribution = {
  sourceCard: string
  costs: Partial<Resource>
}

export type PaymentSolution = {
  resourcesPaid: PaymentResourceMap
  tradesUsed: TradeUsage[]
  cardUsed?: string
  cardUsedBy?: string
  bonusUsed?: string
  bonusChoiceIndex?: Record<string, number>
  bonusChoiceAffectsState?: Record<string, boolean>
  bonusReductions?: Record<string, PaymentResourceMap>
  feeIndex?: number
  feeIdentity?: number
  paymentResourceCovers?: PaymentResourceCoverUsage[]
}

export type PaymentSource = 'reserve' | 'field' | 'card'

export type CropStack = {
  kind: FieldCrop
  remaining: number
}

export type Field = {
  stacks: CropStack[]
  food?: number
  row: number
  col: number
}

export type SupplyWorkerSource = {
  kind: 'supply'
  disposition: 'return-to-supply' | 'remove-from-game'
  workerId?: string
}

export type Worker = {
  id: string
  isActive: boolean
  isNewborn: boolean
  removedFromSupply?: boolean
  supplyUse?: {
    sourceCard?: string
    disposition: SupplyWorkerSource['disposition']
    status: 'reserved' | 'pending' | 'temporary'
    returnRound?: number
  }
}

export type WorkerRef = {
  playerId: string
  workerId: string
  synthetic?: {
    kind: 'linked-occupancy'
    sourceCard: string
    linkedWorkerId: string
  }
  guest?: true
}

export type GuestPlacementScope =
  | { kind: 'spaces'; spaceIds: string[] }
  | { kind: 'accumulation' }

export type GuestRecord = {
  id: string
  sourceCardId: string
  round: number
  where?: GuestPlacementScope
  dispatched?: true
}

export type GuestWorkerSource = { kind: 'guest'; guestId: string }

export type BlockedActionSpaceRef = {
  playerId: string
  workerId: string
  sourceSpaceId: string
}

export type FenceSegmentType = 'fence' | 'palisade'
export type FenceSegmentSource =
  | { kind: 'own'; ownerPlayerId: string }
  | { kind: 'borrowed'; ownerPlayerId: string }
export type FenceSegment = { edge: string; type: FenceSegmentType; source?: FenceSegmentSource }
export type FarmyardExtension = {
  id: string
  sourceCardId?: string
  tiles: FarmTilePosition[]
}

export type StableAnimalAssignment = {
  animalType: AnimalKey
  animalCount: number
}

export type FruitTree = FarmTilePosition & { wood: number }

export type Mill = FarmTilePosition & { cardId: string }

export type PlayerState = {
  id: string
  name: string
  nameIsDefault?: boolean
  color: 'red' | 'yellow' | 'blue' | 'black' | 'green' | 'purple'
  resources: Resource
  farmyardExtensions?: FarmyardExtension[]
  farmTerrain?: FarmTerrainTile[]
  farmyardSpaceStates?: FarmyardSpaceState[]
  canals?: string[]
  fruitTrees?: FruitTree[]
  mills?: Mill[]
  workers: Worker[]
  guests?: GuestRecord[]
  sickWorkerIds?: string[]
  rooms: number
  houseType: 'wood' | 'clay' | 'stone'
  fields: Field[]
  roomTiles: FarmTilePosition[]
  stableTiles: FarmTilePosition[]
  stablePieceIds?: Record<string, number>
  turnConstruction?: {
    stablePieces: string[]
    roomType?: PlayerState['houseType']
    fenceBuilt: boolean
  }
  improvements: string[]
  improvementTypeOverrides?: Readonly<Partial<Record<string, 'minor'>>>
  minorHand: string[]
  minorPlayed: string[]
  occupationHand: string[]
  occupationPlayed: string[]
  extraOccupationsFromCards: string[]
  playedCards: string[]
  houseAnimals: Record<string, AnimalKey>
  stableAnimals: Record<string, StableAnimalAssignment>
  pastures: Pasture[]
  fenceSegments: FenceSegment[]
  majorEffects: MajorEffectState
  startPlayer: boolean
  activeModifiers: CostModifier[]
  cardStates: CardStates
  stats: PlayerStats
  lastDraftSubmission?: import('../draft/types').DraftPickPayload
  parentCards: PlayerParentCards
  supplyTokensConsumed?: SupplyTokenCounts
  preferences?: PlayerPreferences
  _activeActionBonusSources?: string[]
  _extraTurnSkipCountsByCard?: Record<string, number>
  _extraTurnConsumedCountsByCard?: Record<string, number>
}

export type PlayerPreferences = {
  autoResolveIndependentReactions: boolean
}

export type FarmTilePosition = {
  row: number
  col: number
}

export type FarmyardSpaceStateKind =
  | 'blocked-farmyard-space'
  | 'farmyard-goods-token'
  | 'field-goods-token'
  | 'non-field-crop-space'

export type FarmyardSpaceState = {
  spaceKey: string
  sourceCardId: string
  kind: FarmyardSpaceStateKind
  resources?: Partial<Resource>
  crop?: CropStack
  bonusVp?: number
  claimPolicy?: 'when-no-longer-unused' | 'when-sowed'
  blocksPlacement?: boolean
  pastureBorder?: boolean
}

export type Pasture = {
  id: string
  tiles: FarmTilePosition[]
  animalType: AnimalKey | null
  animalCount: number
  animalCounts?: Partial<Record<AnimalKey, number>>
}

export type MajorEffectState = {
  wellRounds: number
}

export type CardState = {
  flagged?: boolean
  infobox?: string
  infoboxParts?: CardInfoboxPart[]
  counters?: Record<string, number>
  extraData?: Record<string, unknown>
  privateData?: Record<string, unknown>
  stack?: string[]
  pledge?: ImprovementPledge
}

export type ImprovementPledge = {
  sourceCardId: string
}

export type CardResourceStats = {
  used: number
  gained: CardStatGained
  paid: Partial<Resource>
  saved: Partial<Resource>
  receivedPayment: Partial<Resource>
  paidToOthers: Partial<Resource>
}

export type CardStates = Record<string, CardState>

export type DraftHistoryEntry = {
  cardId: string
  draftTurn: number
  playedTurn?: number
}

export type PlayerStats = {
  placedFarmers: number
  firstPlayerCount: number
  totalRoomsBuilt: number
  totalMajorBuilt: number
  totalMinorBuilt: number
  totalOccupationBuilt: number
  harvestedGrain: number
  harvestedVegetable: number
  resourcesFromBoard: Partial<Resource>
  resourcesFromCards: Partial<Resource>
  resourcesConverted: Partial<Resource>
  foodFromConversion: Partial<Resource>
  draftHistory: DraftHistoryEntry[]
  draftDiscarded: string[]
}

export type LogEntry = {
  key: string
  params?: Record<string, unknown>
  sourceEvent?: { occurrenceId: string; rowIndex: number }
  playerId?: string
  playerRefs?: Record<string, string>
}

export type PlayerParentCards = {
  mother: MotherParentCardId | null
  father: FatherParentCardId | null
}

export type ParentSelectionCandidates = {
  mother: MotherParentCardId[]
  father: FatherParentCardId[]
}

export type ParentSelectionSubmission = {
  mother: MotherParentCardId
  father: FatherParentCardId
}

export type ParentSelectionState = {
  candidates: Record<string, ParentSelectionCandidates>
  submissions: Record<string, ParentSelectionSubmission | null>
}

export type FutureMeepleRoomType = 'wood' | 'clay' | 'stone'

export type FutureMeeple = {
  id: string
  cardId: string
  playerId: string
  round: number
  actionId: string | null
  resources: FutureMeepleResourceMap
  roomType?: FutureMeepleRoomType
  actionContext?: ActionContext
}

export type ScheduledEffectPreview = {
  round: number
  sourceCard: string
  timing?: import('./rule-plans').TimedRulePhase | 'afterBeforeReturnHomeHooks' | 'afterReturnHomeHooks'
  description: ChoiceDescriptionPreview
  count: number
}

export type FutureMeepleSourceSummary = {
  key: 'log.salterFutureFood'
  params: {
    cardId: string
    animals: string
    sheep: number
    boar: number
    cattle: number
    futureFood: number
    schedule: string
  }
}

export type FutureMeepleRequest =
  | {
      cardId: string
      playerId: string
      sourceSummary?: FutureMeepleSourceSummary
      fromPlayerSupply?: boolean
      startRound: number
      count: number
      resources: FutureMeepleResourceMap
      actionContext?: ActionContext
    }
  | {
      cardId: string
      playerId: string
      sourceSummary?: FutureMeepleSourceSummary
      fromPlayerSupply?: boolean
      entries: {
        round: number
        resources?: FutureMeepleResourceMap
        roomType?: FutureMeepleRoomType
        actionContext?: ActionContext
      }[]
    }

export type HarvestedCropSummaryEntry = {
  row: number
  col: number
  crop: CropStack['kind']
  amount: number
  sources: string[]
  nonField?: true
}

export type HarvestCountApplication = {
  row: number
  col: number
  crop: CropStack['kind']
  count: number
  sources: string[]
  tags: string[]
  scope: 'top-stack' | 'field'
}

export type HarvestReapSummary = {
  resources: Partial<Resource>
  grainFields: number
  vegetableFields: number
  harvestedCrops?: HarvestedCropSummaryEntry[]
  harvestCountApplications?: HarvestCountApplication[]
  harvestedPositions?: { row: number; col: number }[]
  fieldFood?: number
}

export type HarvestBreedSummary = {
  resources: Partial<Resource>
  animalTypes: number
  animalCount: number
}

export type OpenBirth = {
  parents: Partial<Record<AnimalKey, number>>
  newborns: Partial<Record<AnimalKey, number>>
  offFarm?: Partial<Record<AnimalKey, number>>
  settled?: true
  cookingClosed?: true
}

export type RoundPhase = 'preparation' | 'work' | 'returning-home' | 'harvest' | 'field' | 'feeding' | 'breeding'

export type MajorSupplyStack = {
  stackId?: string
  familyId: string
  visibleId: string | null
  cardIds: string[]
}

export type SnakeOpeningState = {
  reversed: boolean
}

export type GameSeed = number | string

export type GameState = {
  team?: import('./team').TeamState
  round: number
  phase: 'draft' | 'solo-hand-selection' | 'parent-selection' | 'playing'
  roundPhase: RoundPhase
  draft: import('../draft/types').DraftState | null
  draftMode?: 'simultaneous'
  draftPoolSize?: number
  soloHandMode?: SoloHandMode
  soloHandSelection?: SoloHandSelectionState | null
  parentSelection: ParentSelectionState | null
  currentPlayerIndex: number
  roundFirstPlayerId?: string
  workEndWindowRound?: number
  players: PlayerState[]
  actionSpaces: ActionSpace[]
  log: LogEntry[]
  events: GameEvent[]
  nextEventSeq: number
  publicEventArchive: PublicEventArchivePacket[]
  nextPublicEventArchivePacketSeq: number
  roundActionOrder: (string | null)[]
  gameSeed: GameSeed
  rngTick?: number
  pendingUndoBoundary?: boolean
  availableMajorImprovements: string[]
  majorImprovementSupply?: MajorSupplyStack[]
  futureMeeples: FutureMeeple[]
  pendingFutureMeeples: FutureMeepleRequest[]
  gameOver: boolean
  enableCommunityDeck: boolean
  enableParentCards: boolean
  enableThroughTheSeasons: boolean
  throughTheSeasons: ThroughTheSeasonsState | null
  enableFarmersOfTheMoor?: boolean
  enableMoorBalanceRules?: boolean
  farmersOfTheMoor?: FarmersOfTheMoorState | null
  enableIrrigation?: boolean
  enableSnakeOpening: boolean
  snakeOpening: SnakeOpeningState | null
  cardEdition?: CardEdition
  classicDeckIds?: string[]
  deckIds?: string[]
  ordinaryCardDecks: OrdinaryCardDecks
  ordinaryCardDrawChoices: Record<string, OrdinaryCardDrawChoice>
  nextOrdinaryCardDrawChoiceSeq: number
  harvestReapSummary?: Record<string, HarvestReapSummary>
  harvestBreedSummary?: Record<string, HarvestBreedSummary>
  harvestBirths?: Record<string, OpenBirth>
  nonHarvestBirths?: Record<string, OpenBirth>
  completedFeedingPhases: number
}

export type CanBeExecutedByPlayerContext = {
  turnScopeProjection?: TurnScopeProjection
  actionHooks: ActionHookRegistry | undefined
  params?: Record<string, unknown>
  space?: ActionSpace
  sourceCard?: string
  actionContext?: ActionContext
  completedTransactionEvents?: readonly GameEvent[]
}

export type CanBeExecutedByPlayer = (
  state: GameState,
  player: PlayerState,
  context?: CanBeExecutedByPlayerContext,
) => boolean

export type ActionContext = Record<string, unknown> & {
  /** Farm owner for this build; the action executor remains its builder and payer. */
  targetFarmPlayerId?: string
  allowedRoomTypes?: readonly PlayerState['houseType'][]
  costBonuses?: Bonus[]
  submittedExchangeBatch?: ExchangeBatchEntry[]
  reserveAnimalPayment?: true
  harvestFeed?: true
}

export type ExchangeBatchEntry = {
  trade: Trade
  count: number
  harvestRound?: number
}

export type ActionAvailabilityContext = {
  actionHooks: ActionHookRegistry | undefined
  state: GameState
  player: PlayerState
  space?: ActionSpace
  params?: Record<string, unknown>
  sourceCard?: string
  actionContext?: ActionContext
}

export type KnownCandidateRandom = {
  cardId: string
  key: string
  candidates: readonly string[]
  visibility: 'internal' | 'player-private'
}

export type ProtectedObservation = {
  recipientPlayerIds: string[]
  knownToPlayerIds?: string[]
} & (
  | { kind: 'random'; knownCandidateRandom?: KnownCandidateRandom }
  | { kind: 'hidden-information'; knownCandidateRandom?: never }
)

export type ActionSpaceUseContext = { newPlacement: boolean; personUse?: PersonUseReceipt; useId?: string; ciderWith?: string; ciderDraws?: number }

export type TurnScopeProjection = { kind: 'next-turn'; playerId: string }

export type ActionExecutionContext = {
  actionSpaceUse?: ActionSpaceUseContext
  turnScopeProjection?: TurnScopeProjection
  actionHooks: ActionHookRegistry | undefined
  completedTransactionEvents?: readonly GameEvent[]
  previewMode?: 'base'
  state: GameState
  player: PlayerState
  space: ActionSpace
  costs?: Partial<Resource>
  costTrades?: Trade[]
  costBonuses?: Bonus[]
  paymentResourceProviders?: CardProvidedPaymentResourceProvider[]
  costAttribution?: ActionCostAttribution[]
  params?: Record<string, unknown>
  sourceCard?: string
  actionContext?: ActionContext
  emitPrivateEvent?: (event: PrivateGameEvent) => void
  reportProtectedObservation?: (observation: ProtectedObservation) => void
}

export type ActionFlowPlanningContext = Pick<ActionExecutionContext,
  'actionHooks' | 'state' | 'player' | 'space' | 'params' | 'sourceCard' | 'actionContext' | 'previewMode'
  | 'costs' | 'costTrades' | 'costBonuses' | 'paymentResourceProviders' | 'costAttribution'>

export type ActionMutationContext = ActionExecutionContext & {
  eventSink: EventSink
}

export type ActionCostPreview = {
  unitCost?: 'room' | 'stable' | 'fence'
  dependsOnHouseType?: boolean
  isStructurallyPossible?: (context: ActionAvailabilityContext) => boolean
  canExecute?: (
    context: ActionAvailabilityContext,
    costOverride?: Partial<Resource>,
  ) => boolean
  getBaseCost: (context: ActionAvailabilityContext) => Partial<Resource>
}

export type ChoiceResourceLocation =
  | { kind: 'player' }
  | { kind: 'card'; cardId: string }
  | { kind: 'actionSpace'; spaceId: string; nameKey: string }

export type RuleAmount = number
  | { kind: 'supply'; resource: keyof Resource }
  | { kind: 'fields'; crop: 'grain' | 'vegetable' }
  | { kind: 'family' }
  | { kind: 'crop-total' }
  | { kind: 'major-improvements' }
  | { kind: 'card-fact'; fact: string }
  | { kind: 'occupied-round-spaces' }
  | { kind: 'scale'; value: RuleAmount; by: number }
  | { kind: 'min'; values: readonly RuleAmount[] }
  | { kind: 'sum'; values: readonly RuleAmount[] }
  | { kind: 'divide'; value: RuleAmount; by: number }

export type RuleCondition =
  | { kind: 'house-type'; houseType: PlayerState['houseType'] }
  | { kind: 'room-for-newborn' }
  | { kind: 'has-fields' }
  | { kind: 'card-flag' }
  | { kind: 'card-fact-positive'; fact: string }
  | { kind: 'inactive-supply-worker' }
  | { kind: 'card-fact-true'; fact: string }
  | { kind: 'purchased-by-round'; round: number; fact: string }
  | { kind: 'extra-room-active'; fact: string }
  | { kind: 'compare'; left: RuleAmount; operator: 'eq' | 'ge' | 'gt'; right: RuleAmount }
  | { kind: 'all'; conditions: readonly RuleCondition[] }

export type ChoiceEffectPreview =
  | { kind: 'collection'; spaceId: string; spaceNameKey: string; resourceTypes: (keyof Resource)[] }
  | { kind: 'resourceBatchExchange'; available: Partial<Resource>; receiveResources: (keyof Resource)[]; minTotal: number; maxTotal: number }
  | { kind: 'workerRecall'; destination: { kind: 'home' } | { kind: 'card'; cardId: string }; workers: { workerId?: string; spaceId: string; spaceNameKey: string }[]; select: boolean; noOp: boolean }
  | { kind: 'exchangeCatalog'; choices: { sourceCard?: string; resourcesPaid: Partial<Resource>; resourcesGained: Partial<Resource>; minTimes: number; maxTimes: number }[] }
  | { kind: 'resourceSetSelection'; choices: (keyof Resource)[]; minDistinct: number; maxDistinct: number; resourcesPerChoice: number; extraGain: Partial<Resource>; quantitiesByUse?: readonly number[] }
  | { kind: 'resourceBundle'; resources: Partial<Resource> }
  | { kind: 'cardRecordSelection'; cardId: string; count: number; choices: Partial<Resource>[] }
  | { kind: 'cardStack'; cardId: string; item: string; amount: number }
  | { kind: 'scoringReserve'; resourcesReserved: Partial<Resource>; bonusVp: number }
  | { kind: 'animalCapacity'; amount: number }
  | { kind: 'virtualRoom'; amount: number; animalCapacity: number }
  | { kind: 'fenceReserve'; amount: number }
  | { kind: 'resourceSale'; stage?: 'buyer-offer'; resourcesSold: Partial<Resource>; supplyReward: Partial<Resource>; buyerPays: Partial<Resource> }
  | { kind: 'resourceQuantitySchedule'; choices: { resource: keyof Resource; available: number; rounds: number[]; resourcesPerUnit: Partial<Resource> }[]; preset?: Partial<Resource> }
  | { kind: 'cardCounter'; cardId: string; counter: string; amount: number }
  | { kind: 'terrainOperation'; operation: 'place' | 'remove' | 'replace-kind' | 'replace-with-field' | 'cover'; from?: 'forest' | 'moor'; to?: 'forest' | 'moor' | 'field'; minSelections: number; maxSelections: number; visibleLayerOnly?: true; requiresUncovered?: true; adjacentFieldRequiredWhenPresent?: true; gainPerSelection?: Partial<Resource>; bonusVpPerSelection?: number }
  | { kind: 'fieldOperation'; operation:
      | { kind: 'replace'; from: 'grain' | 'vegetable'; fromAmount: number; to: 'grain' | 'vegetable'; toAmount: number }
      | { kind: 'remove-top'; amount: number; crop?: 'grain' | 'vegetable'; gain: Partial<Resource> }
      | { kind: 'discard-all' }
      | { kind: 'move'; amount: number };
      minSelections: number; maxSelections: number; location?: 'crop-space' }
  | { kind: 'animalPose'; animal: 'horse'; amount: number; pose: 'lying'; resourcesGained: Partial<Resource> }
  | { kind: 'familyGrowth'; roomRequired: boolean; heldOnCard?: string }
  | { kind: 'harvestFields'; privatePhase: boolean }
  | { kind: 'cardSelection'; types: ('major' | 'minor')[] | ['occupation']; allowedCards?: string[]; resourcesPaid?: Partial<Resource> }
  | { kind: 'roundCardSelection'; ranges: readonly { from: number; to?: number; types: readonly ('major' | 'minor')[] }[] }
  | { kind: 'firstMissingResource'; resources: readonly (keyof Resource)[]; amount: number }
  | { kind: 'bakeRecipes'; recipes: { sourceCard: string; exchange: Extract<ChoiceEffectPreview, { kind: 'resourceExchange' }>; quantityLimit: number }[] }
  | { kind: 'fencePlan'; segments: { kind: FenceSegmentType; woodCost: number; min?: number; max?: number }[]; totalBounds?: { min?: number; max?: number }; fixedWood: number; freeFences: number; borrowed: boolean; paymentBudget?: PaymentResourceMap }
  | { kind: 'resourceTransfer'; resources: Partial<Resource>; recipients: NonNullable<ChoiceDescriptionPreview['actor']>[]; payer?: NonNullable<ChoiceDescriptionPreview['actor']> }
  | { kind: 'ruleOperation'; operation: RuleOperationPreview }
  | { kind: 'unitCost'; resourcesPaid: Partial<Resource>; actionNameKey: string; unit?: 'room' | 'stable' | 'fence' | 'canal' | 'fruitTree'; max?: number; fixedFee?: Partial<Resource> }
  | { kind: 'occupationFees'; food: readonly number[] }
  | { kind: 'timedOperation'; operation: 'return-worker' | 'remove-worker' | 'release-held-worker' | 'skip-harvest' | 'skip-field-and-breed' | 'exclusive-use-expires' | 'receive-guest'; actionNameKey?: string }
  | { kind: 'formulaGain'; resources: Readonly<Partial<Record<keyof Resource, RuleAmount>>> }
  | { kind: 'rule'; description: ChoiceDescriptionPreview }
  | { kind: 'actionCosts'; actionNameKey: string; options: { amount: number; paymentOptions: Extract<ChoiceEffectPreview, { kind: 'payment' }>[] }[] }
  | { kind: 'fieldContents'; resources: Partial<Resource>; sourceCard?: string }
  | { kind: 'cardScore'; cardId: string; delta: number }
  | { kind: 'actionSpace'; spaceId: string; nameKey: string; description?: ChoiceDescriptionPreview }
  | { kind: 'futureOffers'; entries: { round: number; resources: Partial<Resource>; resourcesPaid: Partial<Resource>; actionNameKey?: string }[] }
  | { kind: 'resourceMovement'; resources: Partial<Resource>; from: ChoiceResourceLocation; to: ChoiceResourceLocation }
  | {
      kind: 'futureSchedule'
      entries: {
        round: number
        endRound?: number
        resources: Partial<Resource>
        actions?: { kind: 'field' | 'stable' | 'fence' | 'forest' | 'moor'; amount: number; resourcesPaid?: Partial<Resource> }[]
        resourceCondition?: { kind: 'min-resource'; resource: keyof Resource; amount: number }
        roomType?: FutureMeepleRoomType
      }[]
    }
  | {
      kind: 'resourceExchange'
      resourcesPaid?: PaymentResourceMap
      resourcesGained?: Partial<Resource>
      bonusVp?: number
    }
  | {
      kind: 'payment'
      resourcesPaid?: PaymentResourceMap
      cardUsed?: string
      sourceCards?: string[]
    }
  | {
      kind: 'text'
      text: string
    }

export type ChoiceDescriptionPreview =
  ({ kind: 'conditional'; condition: RuleCondition; body: ChoiceDescriptionPreview } | {
      kind: 'action'
      showLabel?: boolean
      labelKey: string
      labelParams?: Record<string, unknown>
      effectPreview?: ChoiceEffectPreview
    }
  | {
      kind: 'group'
      labelKey?: string
      labelParams?: Record<string, unknown>
      operator: 'sequence' | 'xor' | 'or' | 'parallel'
      separator: string
      parts: ChoiceDescriptionPreview[]
    }) & {
      optional?: boolean
      workerPlacement?: 'sick-preferred'
      actor?: { playerId: string; name: string; nameIsDefault: boolean; index: number }
    }

export type ChoiceFarmPosition = FarmTilePosition & { sourceCard?: string; cardFieldSlot?: number }
export type ChoiceFarmTarget =
  | { kind: 'farm-cell'; playerId: string; positions: ChoiceFarmPosition[] }
  | { kind: 'logical-field'; playerId: string; fieldId: string; positions: ChoiceFarmPosition[]; resources: Partial<Resource> }

export type ImprovementPurchase =
  | { sourceKind: 'major'; cardType: 'major' | 'minor' }
  | { sourceKind: 'minor'; cardType: 'minor' }

export type ActionChoiceOption = {
  value: string
  labelKey: string
  labelRole?: 'identity'
  improvementPurchase?: ImprovementPurchase
  labelParams?: Record<string, unknown>
  sourceCard?: string
  effectPreview?: ChoiceEffectPreview
  descriptionPreview?: ChoiceDescriptionPreview
  quantityLimit?: number
  target?: ChoiceFarmTarget
  targetCard?: { cardId: string; actionNameKeys: string[] }
  disabled?: boolean
  disabledReasonKey?: string
}

export type InternalActionChild = {
  actionId: string
  targetPlayerId?: string
  params?: Record<string, unknown>
  sourceCard?: string
  actionContext?: ActionContext
  resultKey?: string
  paymentInfoFrom?: string
}

export type InternalActionChildren = {
  beforeHostListeners?: InternalActionChild[]
  afterHostCommitListeners?: InternalActionChild[]
  afterHostListeners?: InternalActionChild[]
}

export type BeforeHostContextContribution = {
  key: string
  sourceCard: string
  value: Record<string, unknown>
}

export type FarmTerrainChange = FarmTilePosition & {
  before: Pick<FarmTerrainTile, 'kind' | 'covered'> | null
  after: Pick<FarmTerrainTile, 'kind' | 'covered'> | null
  fieldCreated: boolean
}
export type FarmTerrainOperationMode = 'place' | 'remove' | 'replace-kind' | 'replace-with-field' | 'cover'

export type StableConstruction = FarmTilePosition & { ordinal: number } & (
  | { kind: 'normal'; pieceId: number }
  | { kind: 'special'; sourceCardId: string }
)

export const FARM_LAYOUT_KEYS = ['roomTiles', 'stableTiles', 'fields', 'fenceSegments', 'pastures', 'farmTerrain', 'farmyardExtensions', 'farmyardSpaceStates', 'canals', 'fruitTrees', 'mills'] as const satisfies readonly (keyof PlayerState)[]

export type FarmOperationResult = {
  playerId: string
  positions: FarmTilePosition[]
  sourceCardId?: string
  newlyUsedTiles: Array<FarmTilePosition & { playerId: string }>
  before: Pick<PlayerState, typeof FARM_LAYOUT_KEYS[number]>
  after: Pick<PlayerState, typeof FARM_LAYOUT_KEYS[number]>
} & (
  | { kind: 'rooms'; roomType: PlayerState['houseType'] }
  | { kind: 'stables'; stables: StableConstruction[] }
  | { kind: 'canals'; edges: string[] }
  | { kind: 'fruit-trees' | 'mill' }
  | { kind: 'plow' | 'fence' | 'pastures' | 'space-states' | 'extension' | 'remove-stables' | 'remove-fences' | 'remove-fields' | 'remove-rooms' | 'crops' }
  | { kind: 'terrain'; terrainMode: FarmTerrainOperationMode; terrainChanges: FarmTerrainChange[] }
)

export type ActionExecutionResult =
  | { type: 'ok'; personUse?: PersonUseReceipt; resourcesGained?: Partial<Resource>; resourcesPaid?: PaymentResourceMap; extraData?: Record<string, unknown>; internalChildren?: InternalActionChildren; beforeHostContributions?: BeforeHostContextContribution[]; farmOperations?: FarmOperationResult[] }
  | { type: 'request'; request: InteractionRequest; promptKey?: PromptKey; promptParams?: Record<string, unknown>; sourceCard?: string; extraData?: Record<string, unknown> }
  | { type: 'fail'; errorKey: string; recoverable?: boolean }
  | { type: 'flow'; flow: ActionFlow; personUse?: PersonUseReceipt; extraData?: Record<string, unknown>; farmOperations?: FarmOperationResult[] }
export type AnytimeWindow = { allowed: true; blockedIds?: string[] } | { allowed: false }

export type ActionFlow = (
  | {
      type: 'leaf'
      actionId: string
      optional?: boolean
      promptKey?: PromptKey
      params?: Record<string, unknown>
      sourceCard?: string
      actionContext?: ActionContext
      optionId?: string
      choiceLabelKey?: string
      choiceLabelParams?: Record<string, unknown>
      effectPreview?: ChoiceEffectPreview
      targetPlayerId?: string
      expandFlow?: boolean
      spaceUse?: ActionSpaceUseContext & { completePlacement?: true }
      completionBarrier?: true
    }
  | ({
      requiresExplicitChoice?: boolean
      anytimeActionId?: string
      anytimeActivation?: AnytimeActivation
      promptKey?: PromptKey
      children: ActionFlow[]
      optionId?: string
      optional?: boolean
      mode?: 'all' | 'trigger-select'
      triggerSelectOnce?: boolean
      sourceCard?: string
      choiceLabelKey?: string
      choiceLabelParams?: Record<string, unknown>
      targetPlayerId?: string
    } & ({ type: 'seq'; moorCompletion?: MoorCompletionFrame } | { type: 'or' | 'xor' | 'parallel' }))
 ) & { anytimeWindow?: AnytimeWindow }

export type ActionDefinition = {
  baseDescriptionPreview?: ChoiceDescriptionPreview
  id: string
  nameKey: string
  descriptionKey: string
  rulesKey?: string
  roundAvailable: number
  gainPerRound: Partial<Resource>
  players?: number[]
  linkedGroupId?: string
  maxOccupancy?: number | null
  strictCanExecute?: boolean
  anytime?: boolean
  allowAnytimeReentry?: boolean
  idleOnly?: boolean
  producesProtectedObservation?: true
  farmBuild?: { kinds: readonly ('rooms' | 'stables' | 'fences')[] }
  canBeExecutedByPlayer: CanBeExecutedByPlayer
  originalActionCondition?: (context: ActionExecutionContext) => boolean
  canBeOfferedByPlayer?: CanBeExecutedByPlayer
  canBeOfferedBeforeScoring?: (state: GameState, player: PlayerState) => boolean
  isAlreadySatisfied?: (
    context: ActionExecutionContext & { transactionEvents: readonly GameEvent[] },
  ) => boolean
  costPreview?: ActionCostPreview
  previewEffect?: (context: ActionExecutionContext) => ChoiceEffectPreview | undefined
  projectInteractionRequest?: (
    context: ActionFlowPlanningContext & { afterAnytime: boolean },
    request: InteractionRequest,
  ) => { request: InteractionRequest; promptKey?: PromptKey; actionContextWrite?: ActionContext }
  flowFactory?: (context: ActionFlowPlanningContext) => ActionFlow | undefined
  execute: (context: ActionMutationContext) => ActionExecutionResult
  resolveChoice?: (
    context: ActionMutationContext,
    choice: string,
    payload?: Record<string, unknown>,
  ) => ActionExecutionResult
  completeInternalChildren?: (
    context: ActionMutationContext,
    result: Extract<ActionExecutionResult, { type: 'ok' }>,
    internalResults: Record<string, ActionExecutionResult>,
  ) => Extract<ActionExecutionResult, { type: 'ok' }>
  committedChoice?: (
    context: ActionExecutionContext,
    result: Extract<ActionExecutionResult, { type: 'ok' }>,
  ) => string | undefined
  skipChoiceWrap?: boolean
  authoritativeChoiceOptions?: boolean
  getBaseChoiceOptions?: (
    context: ActionExecutionContext,
  ) => ActionChoiceOption[]
  choicePromptKey?: PromptKey
  noChoiceLogKey?: string
  emitLeafActionDetail?: boolean
  flow?: ActionFlow
}

export type ActionSpace = ActionDefinition & {
  hostCardId?: string
  ownerId?: string
  resources: Resource
  takenBy: WorkerRef[]
  blockedBy?: BlockedActionSpaceRef[]
  exclusiveUse?: { playerId: string; sourceCardId: string; untilRound: number }
  coveredBy?: string
}

export type ResourceBatchExchangePayload = {
  discard: Partial<Record<keyof Resource, number>>
  receive: Partial<Record<keyof Resource, number>>
}

export type FeedQueueEntry = {
  index: number
}

export type FeedExchangeCatalogEntry = {
  sourceId: string
  exchangeIndex: number
  from: Partial<Resource>
  to: Partial<Resource>
  max?: number
  fromFarmyard?: boolean
}

export type ReserveCookingOffer = {
  catalog: FeedExchangeCatalogEntry[]
  available: Partial<Record<AnimalKey, number>>
}

export type SubFlowKind =
  | 'choice'
  | 'animal-reorg'
  | 'confirm-next-player'
  | 'confirm-player-switch'
  | 'feed'
  | 'heating'
  | 'farm-select'
  | 'selection'
  | 'card-draft'
  | 'engine-blocked'
  | 'resource-quantity-select'
  | 'resource-batch-exchange-select'
  | 'marketplace-select'

export type FarmSelectType = 'plow' | 'sow' | 'fence' | 'room' | 'stable' | 'canal'
export type SelectionKind = 'farm-position' | 'occupation-hand'

export type ChoiceMultiSelect = {
  valuePrefix: string
  minSelections: number
  maxSelections: number
}

export type InteractionRequest = (
  | MarketplaceRequest
  | { kind: 'solo-hand-selection'; groups: SoloHandSelectionGroup[] }
  | { kind: 'choice'; options: ActionChoiceOption[]; defaultValue?: string; confirmLabelKey?: string; multiSelect?: ChoiceMultiSelect; structuredChoicePrefixes?: string[]; requiresExplicitChoice?: boolean; moorSolo?: MoorSoloChoice }
  | { kind: 'animal-reorg'; zones: InteractionAnimalReorgZone[]; prefill?: boolean; reserveCooking?: ReserveCookingOffer }
  | { kind: 'confirm-next-player'; nextPlayerIndex: number }
  | { kind: 'confirm-player-switch'; fromPlayerIndex: number; toPlayerIndex: number }
  | {
      kind: 'feed'
      remaining: number
      foodUsed: number
      feedQueue?: FeedQueueEntry[]
      exchangeCatalog?: FeedExchangeCatalogEntry[]
      maxTradeTimesBySourceId?: Record<string, number>
      placedAnimals?: Partial<Pick<Resource, AnimalKey>>
    }
  | {
      kind: 'heating'
      playerId: string
      required: number
      requiredWithWoodConversion: number
      separateFuel?: number
      paymentResourceProviders?: CardProvidedPaymentResourceProvider[]
      maxNewSickWorkers: number
      exchangeCatalog: FeedExchangeCatalogEntry[]
      placedAnimals: Partial<Pick<Resource, AnimalKey>>
      feedQueue?: FeedQueueEntry[]
    }
  | {
      kind: 'farm-select'
      farmOwnerPlayerId?: string
      farm: InteractionFarmSelection
      options?: ActionChoiceOption[]
    }
  | {
      kind: 'selection'
      selection: InteractionSelection
      options?: ActionChoiceOption[]
    }
  | {
      kind: 'card-draft'
      draft: import('../draft/types').DraftView
    }
  | {
      kind: 'select-trigger'
      ownerPlayerId: string
      options: ActionChoiceOption[]
    }
  | {
      kind: 'engine-blocked'
      actionId: string
      reasonKey?: PromptKey
    }
  | {
      kind: 'resource-quantity-select'
      cardId: string
      availableByResource: Partial<Record<keyof Resource, number>>
      promptKey?: string
      requireAtLeastOne?: boolean
    }
  | {
      kind: 'resource-batch-exchange-select'
      cardId: string
      discardAvailableByResource: Partial<Record<keyof Resource, number>>
      receiveResources: readonly (keyof Resource)[]
      maxTotal: number
      promptKey?: string
      requireAtLeastOne?: boolean
    }
) & { anytimeWindow?: AnytimeWindow; blockedAnytimeIds?: string[] }

export type InteractionCommand =
  | 'submitSoloHandSelection'
  | 'takeAction'
  | 'resolveChoice'
  | 'commitSelection'
  | 'takeAnytimeAction'
  | 'undoStep'
  | 'undoAction'

export type AnytimeAction = {
  id: string
  labelKey: string
  labelParams?: Record<string, unknown>
  actionId?: string
  sourceCard?: string
  descriptionPreview?: ChoiceDescriptionPreview
}

export type InteractionAnimalReorgZone = {
  id: string
  zoneType: 'pasture' | 'house' | 'stable' | 'card'
  cardId?: string
  ownerPlayerId?: string
  animalOwnerPlayerId?: string
  displayOwnerName?: string
  animalType: AnimalKey | null
  animalCount: number
  animalCounts?: Partial<Record<AnimalKey, number>>
  allowedAnimalType?: AnimalKey | null
  allowedAnimalTypes?: AnimalKey[]
  maxAnimalTypes?: number
  capacity: number
  reservedCapacity?: Partial<Record<AnimalKey, number>>
  farmPosition?: FarmTilePosition
  countsFarmyardSpaceAsUnused?: boolean
  displaySource?: 'played-card' | 'farm-position' | 'borrowed-played-card'
  occupancyGroup?: string
  occupiedZoneLimit?: number
  groupAnimalLimit?: number
  requiredEmptyZoneGroupIds?: string[]
}

export type InteractionFarmSelection =
  | {
      farmType: 'fence'
      selectableEdges: string[]
      fenceSource?: { kind: 'borrowed'; donorCaps: Record<string, number> }
    }
  | {
      farmType: 'room'
      selectableTiles: FarmTilePosition[]
      maxSelections: number
    }
  | {
      farmType: 'stable'
      selectableTiles: FarmTilePosition[]
      maxSelections: number
      specialStablePositions?: FarmTilePosition[]
    }
  | {
      farmType: 'plow'
      selectableTiles: FarmTilePosition[]
    }
  | {
      farmType: 'sow'
      selectableFields: {
        tile: FarmTilePosition
        allowedCrops: FieldCrop[]
        sourceCard?: string
        groupKey?: string
      }[]
      minSelections?: number
      maxSelections?: number
      maxSeedSelections?: number
    }
  | {
      farmType: 'canal'
      selectableEdges: string[]
      maxSelections: number
    }

export type FarmPositionSelectionTarget = FarmTilePosition & {
  sourceCard?: string
  groupKey?: string
  cardFieldSlot?: number
}

export type InteractionSelection =
  | {
      kind: 'farm-position'
      selectablePositions: FarmPositionSelectionTarget[]
      maxSelections: number
      minSelections?: number
      allowedSelectionCounts?: number[]
      validPositionGroups?: FarmTilePosition[][]
      connectedTo?: FarmTilePosition[]
    }
  | {
      kind: 'occupation-hand'
      selectableCards: string[]
      minSelections: number
      maxSelections: number
    }

type InteractionBase = {
  allowedCommands: InteractionCommand[]
  anytimeActions: AnytimeAction[]
}

export type ScoreCategoryKey =
  | 'fields'
  | 'pastures'
  | 'grains'
  | 'vegetables'
  | 'fruits'
  | 'fruitTrees'
  | 'canals'
  | 'sheeps'
  | 'boars'
  | 'cattles'
  | 'horses'
  | 'empty'
  | 'stables'
  | 'clayRooms'
  | 'stoneRooms'
  | 'farmers'
  | 'cards'
  | 'parentCards'
  | 'cardBonusVp'
  | 'beggings'

export type PlayerScoreSummaryLite = {
  playerId: string
  total: number
}

export type InteractionState =
  | (InteractionBase & { stateId: 'idle' })
  | (InteractionBase & {
      stateId: 'wait'
      requestKey?: string
      playerIndex: number
      spaceId?: string
      promptKey?: PromptKey
      promptParams?: Record<string, unknown>
      sourceCard?: string
      request: InteractionRequest
      rejectedCommandKeys?: string[]
    })
  | (InteractionBase & {
      stateId: 'gameover'
      winners?: string[]
      scores?: PlayerScoreSummaryLite[]
    })
