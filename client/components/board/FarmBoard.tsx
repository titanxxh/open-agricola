import { t as translateMessage } from '../../../shared/i18n'
import type { CardStatePresentation } from '../../../shared/contract/card-state'
import { FIELD_CROPS } from '../../../shared/contract/field-crops'
import { memo, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { CardPlayOutcome } from '../../hooks/useCardPlayChoice'
import { useElementWidth } from '../../hooks/useElementWidth'
import type { Locale } from '../../../shared/i18n'
import { t } from '../../../shared/i18n'
import type {
  CardResourceStats,
  CropStack,
  FarmTilePosition,
  PlayerState,
  Resource,
} from '../../../shared/contract/types'
import { formatResources } from '../../utils/format'
import { publicAssetUrl } from '../../utils/public-asset-url'
import { getPlayerDisplayName } from '../../utils/player-name'
import { cardInfoboxText } from '../../../shared/projections/card-infobox'
import { emptyResources } from '../../../shared/contract/state-constants'
import type { ParentCardId } from '../../../shared/parents'
import type {
  PlayerPanelSupplySummary,
} from '../../../shared/domain/player-panel-summary'
import { isFarmyardBorderEdge, parseEdgeId, positionKey } from '../../../shared/domain/farm'
import type { AnimalReorgState, ExtraSowTarget, PendingSowCrop } from '../../types/ui'
import { ResourceLine } from '../common/ResourceLine'
import { cardCounterLabel } from './card-counter-label'
import { formatCardStatsLines, type CardStatLine } from '../common/cardStatsFormat'
import { CardWithCopy } from '../common/CardWithCopy'
import { GuestIcon } from '../common/GuestIcon'
import { WorkerIcons } from '../common/WorkerIcons'
import { ParentCardFace } from '../common/ParentCardFace'
import { PlayerCard, type CardType } from '../common/PlayerCard'
import { getCardDisplayName } from '../common/cardText'
import { millTileArtPath } from '../common/playerCardArt'
import type { FarmBoardProjectionCardFieldTarget, FarmBoardProjectionMill } from '../../app/farm-board-projection'
import { specialStableTopLeftFromCenterKey } from './specialStableCenter'
import { tileVariant } from './farm-tile-variants'
import { canalJoints } from './canal-joints'
import { boardContent, sameBoardInput } from './board-render-input'
import { FarmGroundSprite } from './FarmGroundSprite'
import { HarvestNeedAmount } from './HarvestNeedAmount'
import { harvestNeedLabel, type HarvestNeeds } from './harvest-need'
import { ALL_ANIMAL_KEYS, type AnimalKey } from '../../../shared/contract/animals'
import { currentZoneCapacity, zoneRoomFor, type AnimalZoneCapacity } from '../../../shared/contract/animal-zone-capacity'
import { sumAnimalCounts } from '../../../shared/domain/animal-holder-state'
import { wouldExceedZoneOccupancyLimit } from '../../app/hooks/use-animal-reorg-flow'

type AnimalType = AnimalKey
const ANIMAL_CONTROL_TYPES: readonly AnimalType[] = ALL_ANIMAL_KEYS
type CardAnimalDisplay = {
  animalType: AnimalType | null
  animalCount: number
  animalCounts?: Partial<Record<AnimalType, number>>
  allowedAnimalType?: AnimalType | null
  allowedAnimalTypes?: AnimalType[]
  capacity: number
  zoneId: string
  isReorgDraft: boolean
}
type BorrowedPlayedCardDisplay = CardAnimalDisplay & {
  cardId: string
  cardType: CardType
  ownerPlayerId?: string
  displayOwnerName?: string
  isReorgDraft: boolean
}
type FarmTerrainMarker = {
  row: number
  col: number
  kind: string
  workerId?: string
  resources?: Partial<Resource>
  bonusVp?: number
  sourceCard?: string
}
type PublicCardMarkerDisplay = NonNullable<CardStatePresentation['publicCardMarkers']>[number] & { cardId: string }
type ParentCardDisplay = {
  id: ParentCardId
  infobox?: string
  completedTier?: 1 | 2 | 3
}
type PlayedCardDisplay = {
  cardId: string
  rawId: string
  cardType: CardType
  infobox?: string
  infoboxParts?: CardStatePresentation['infoboxParts']
  displayCounters: Record<string, number>
  resourceStats?: CardResourceStats
  stack: string[]
  cardStacks: CropStack[] | null
  cardStackSelectionTiles: (FarmTilePosition | null)[]
  heldWorkerId?: string
  pledgedBy?: string
  resourceGroups: NonNullable<CardStatePresentation['resourceGroups']>
  animalMarkers: NonNullable<CardStatePresentation['animalMarkers']>
}

const PARENT_CARD_PREVIEW_WIDTH = 320
const PARENT_CARD_PREVIEW_HEIGHT = Math.round((PARENT_CARD_PREVIEW_WIDTH * 560) / 735)

const AnimalCount = ({
  count,
  animalType,
  animalCounts,
  capacity,
}: {
  count: number
  animalType: AnimalType | null
  animalCounts?: Partial<Record<AnimalType, number>>
  capacity: number
}) => {
  const countEntries = animalCounts
    ? ANIMAL_CONTROL_TYPES
        .map((type) => [type, Math.max(0, animalCounts[type] ?? 0)] as const)
        .filter(([, value]) => value > 0)
    : []
  if (countEntries.length > 0) {
    return (
      <span className="pasture-count">
        {countEntries.map(([type, value]) => (
          <span key={type}>
            {value}
            <span className={`res-icon res-icon-${type}`} style={{ marginLeft: '2px', marginRight: '2px' }} />
          </span>
        ))}
        /{capacity}
      </span>
    )
  }
  if (!animalType) {
    return (
      <span className="pasture-count">
        {count}/{capacity}
      </span>
    )
  }
  return (
    <span className="pasture-count">
      {count}
      <span className={`res-icon res-icon-${animalType}`} style={{ marginLeft: '2px', marginRight: '2px' }} />
      /{capacity}
    </span>
  )
}

const FieldCropStack = ({
  locale,
  stacks,
  food = 0,
  selectionTiles = [],
  selectedPositionKeys,
  onToggle,
}: {
  locale: Locale
  stacks: CropStack[]
  food?: number
  selectionTiles?: (FarmTilePosition | null)[]
  selectedPositionKeys?: ReadonlySet<string>
  onToggle?: (tile: FarmTilePosition) => void
}) => {
  if (stacks.length === 0) return null
  const tooltip = stacks
    .map((s) => `${t(locale, `resources.${s.kind}`)} ${s.remaining}`)
    .concat(food > 0 ? `${t(locale, 'resources.food')} ${food}` : [])
    .join(' · ')
  return (
    <div
      className={`field-crop${selectionTiles.some(Boolean) ? ' field-crop-selectable' : ''}`}
      title={tooltip}
      aria-label={tooltip}
    >
      {stacks.map((stack, stackIdx) => {
        const selectionTile = selectionTiles[stackIdx]
        const key = selectionTile ? positionKey(selectionTile) : null
        const icons = Array.from({ length: stack.remaining }, (_, index) => (
          <span
            key={`${stack.kind}-${stackIdx}-${index}`}
            className={`res-icon res-icon-${stack.kind} field-crop-icon`}
            aria-hidden="true"
          />
        ))
        return selectionTile && key && onToggle ? (
          <button
            type="button"
            key={`stack-${stackIdx}-${stack.kind}`}
            className={`field-crop-segment field-crop-${stack.kind} card-field-selection${selectedPositionKeys?.has(key) ? ' selected' : ''}`}
            data-card-field-position={key}
            aria-pressed={selectedPositionKeys?.has(key) ?? false}
            aria-label={`${t(locale, `resources.${stack.kind}`)} ${stack.remaining}`}
            onClick={(event) => {
              event.stopPropagation()
              onToggle(selectionTile)
            }}
          >
            {icons}
          </button>
        ) : (
          <span
            key={`stack-${stackIdx}-${stack.kind}`}
            className={`field-crop-segment field-crop-${stack.kind}`}
          >
            {icons}
          </span>
        )
      })}
      {food > 0 ? (
        <span className="field-food" aria-hidden="true">
          {food}<span className="res-icon res-icon-food" />
        </span>
      ) : null}
    </div>
  )
}

const CardStackItem = ({
  item,
  index,
  stackSize,
}: {
  item: string
  index: number
  stackSize: number
}) => {
  return (
    <span
      className={`res-icon res-icon-${item}`}
      title={`#${stackSize - index}: ${item}`}
    />
  )
}

const CompactResourceItem = ({
  iconClass,
  value,
  label,
}: {
  iconClass: string
  value: ReactNode
  label: string
}) => (
  <span
    className={`res-compact-item ${typeof value === 'number' && value === 0 ? 'is-zero' : 'is-nonzero'}`}
    title={label}
    aria-label={label}
  >
    <span className={`res-icon ${iconClass}`} aria-hidden="true" />
    <span className="res-compact-num">{value}</span>
  </span>
)

const SowChoiceButtons = ({
  locale,
  tileKey,
  currentValue,
  allowedCrops,
  sowRemaining,
  isInteractive,
  updateSowSelection,
  tile,
}: {
  locale: Locale
  tileKey: string
  currentValue: PendingSowCrop | ''
  allowedCrops: PendingSowCrop[]
  sowRemaining: Record<PendingSowCrop, number>
  isInteractive: boolean
  updateSowSelection: (tile: FarmTilePosition, value: string) => void
  tile: FarmTilePosition
}) => {
  const options = FIELD_CROPS
    .map((crop) => ({
      crop,
      enabled: allowedCrops.includes(crop) && sowRemaining[crop] + (currentValue === crop ? 1 : 0) > 0,
    }))
    .filter((option) => option.enabled || currentValue === option.crop)

  return (
    <div className="sow-choice-group" role="radiogroup" aria-label={`${tileKey}-sow-choice`}>
      <button
        type="button"
        className={`sow-choice-button sow-choice-clear${currentValue === '' ? ' active' : ''}`}
        onClick={() => updateSowSelection(tile, '')}
        disabled={!isInteractive}
        aria-pressed={currentValue === ''}
        title={t(locale, 'ui.sowSelectNone')}
      >
        {t(locale, 'ui.sowSelectNone')}
      </button>
      {options.map(({ crop }) => (
        <button
          key={crop}
          type="button"
          className={`sow-choice-button${currentValue === crop ? ' active' : ''}`}
          onClick={() => updateSowSelection(tile, crop)}
          disabled={!isInteractive}
          aria-pressed={currentValue === crop}
          title={t(locale, `resources.${crop}`)}
        >
          <span className={`res-icon res-icon-${crop}`} aria-hidden="true" />
        </button>
      ))}
    </div>
  )
}

type FieldInfo = { stacks: CropStack[]; food?: number }
type FarmTerrainTile = NonNullable<PlayerState['farmTerrain']>[number]

const millTileLabel = (locale: Locale, { cardId, level, goods }: FarmBoardProjectionMill): string => [
  t(locale, 'ui.tileMill', { mill: getCardDisplayName(locale, cardId), level }),
  ...goods.map(([good, amount]) => `${amount} ${t(locale, `resources.${good}`)}`),
].join(t(locale, 'ui.listSeparator'))

type FarmCellTileRenderState = {
  tileKey?: string
  isRoom?: boolean
  isField?: boolean
  isStable?: boolean
  fieldInfo?: FieldInfo
  terrain?: FarmTerrainTile
  terrainMarkers?: FarmTerrainMarker[]
  isPendingRoom?: boolean
  isPendingStable?: boolean
  isRoomSelectable?: boolean
  isStableSelectable?: boolean
  isPositionSelectable?: boolean
  sowSelectableCrops?: PendingSowCrop[]
  isLocked?: boolean
  treeWood?: number
  mill?: FarmBoardProjectionMill
}

type FarmCell = FarmCellTileRenderState & {
  key: string
  type: 'tile' | 'post' | 'fence-h' | 'fence-v' | 'void'
  tileRow?: number
  tileCol?: number
  fenceId?: string
  postId?: string
}

const ROOM_LAYOUT_VARIANTS: Record<PlayerState['color'], readonly (readonly number[])[]> = {
  red: [
    [0, 12, 4, 9, 10],
    [5, 1, 7, 3, 4],
    [3, 11, 2, 8, 6],
  ],
  yellow: [
    [10, 3, 2, 0, 6],
    [15, 11, 7, 14, 4],
    [5, 1, 4, 12, 13],
  ],
  blue: [
    [1, 5, 13, 8, 12],
    [2, 0, 10, 3, 15],
    [7, 11, 6, 14, 4],
  ],
  black: [
    [12, 2, 0, 7, 11],
    [13, 9, 15, 4, 5],
    [6, 3, 14, 8, 1],
  ],
  green: [
    [10, 3, 2, 0, 6],
    [15, 11, 7, 14, 4],
    [5, 1, 4, 12, 13],
  ],
  purple: [
    [7, 1, 2, 15, 0],
    [3, 5, 14, 12, 4],
    [8, 11, 10, 9, 6],
  ],
}

const roomLayoutClass = (color: PlayerState['color'], row: number, col: number) =>
  `room-layout-${tileVariant(ROOM_LAYOUT_VARIANTS[color], row, col)}`

const roomSpriteClass = (houseType: PlayerState['houseType']) =>
  houseType === 'clay'
    ? 'meeple-roomClay'
    : houseType === 'stone'
      ? 'meeple-roomStone'
      : 'meeple-roomWood'

const FENCE_COLORS: Record<PlayerState['color'], string> = {
  red: 'ff0000',
  yellow: 'ffa500',
  blue: '72c3b1',
  black: '7b7b7b',
  green: '008000',
  purple: '982fff',
}

const fenceColor = (color: PlayerState['color'] | undefined) =>
  color ? FENCE_COLORS[color] : undefined

const canCardZoneAcceptAnimal = (display: CardAnimalDisplay, animalType: AnimalType) => {
  if (display.allowedAnimalTypes && !display.allowedAnimalTypes.includes(animalType)) return false
  if (display.allowedAnimalType && display.allowedAnimalType !== animalType) return false
  return true
}

export type FarmBoardView = {
  locale: Locale
  players: Pick<PlayerState, 'id' | 'name' | 'nameIsDefault' | 'color'>[]
  currentPlayer: Pick<PlayerState, 'id'>
  displayPlayer: PlayerState
  visiblePlayerIds: readonly string[]
  activePlayerId?: string
  turnPlayerId?: string
  playerPanelSummary: PlayerPanelSupplySummary
  harvest?: HarvestNeeds
  devMode: boolean
  currentStartPlayerId: string
  nextStartPlayerId: string
  playedCards?: string[]
  farmCells: FarmCell[]
  farmGridColumns?: number
  roomPositions: Set<string>
  fieldPositions: Set<string>
  fieldMap: Map<string, FieldInfo>
  stablePositions: Set<string>
  pendingRoomSet: Set<string>
  pendingStableSet: Set<string>
  roomSelectableSet: Set<string>
  stableSelectableSet: Set<string>
  specialStableSelectableSet: Set<string>
  pendingSpecialStableKey: string | null
  builtSpecialStableKeys: Set<string>
  maxStableSelections: number
  plowSelectableSet: Set<string>
  pendingPlowTile: FarmTilePosition | null
  positionSelectableSet: Set<string>
  pendingPositionSelections: Set<string>
  pendingSowSelections: Record<string, PendingSowCrop>
  sowRemaining: Record<PendingSowCrop, number>
  sowSelectableMap: Map<string, PendingSowCrop[]>
  extraSowTargets: ExtraSowTarget[]
  cardFieldTargets?: FarmBoardProjectionCardFieldTarget[]
  pastureTiles: Map<string, { pastureId: string; isCorner: boolean }>
  pastureDisplayMap: Map<
    string,
    {
      animalType: AnimalType | null
      animalCount: number
      animalCounts?: Partial<Record<AnimalType, number>>
      allowedAnimalType?: AnimalType | null
      maxAnimalTypes?: number
    } & Partial<AnimalZoneCapacity>
  >
  pastureCapacityMap: Map<string, number>
  houseDisplayMap: Map<string, { animalType: AnimalType | null; animalCount: number }>
  stableDisplayMap: Map<
    string,
    { animalType: AnimalType | null; animalCount: number } & AnimalZoneCapacity
  >
  cardDisplayMap?: Map<string, CardAnimalDisplay>
  farmCardDisplayMap?: Map<string, CardAnimalDisplay[]>
  borrowedPlayedCardDisplays?: BorrowedPlayedCardDisplay[]
  lockedTileKeys?: Set<string>
  publicCardMarkers?: PublicCardMarkerDisplay[]
  farmTerrainMarkerMap?: Map<string, FarmTerrainMarker[]>
  parentCardDisplays?: ParentCardDisplay[]
  playedCardDisplays?: PlayedCardDisplay[]
  isReorgActive: boolean
  reorgRemaining: Record<AnimalType, number> | null
  hasReorgOverflow: boolean
  animalReorg: AnimalReorgState | null
  pendingFenceSet: Set<string>
  pendingFenceSourceMap?: Record<string, string>
  pendingPalisadeSet?: Set<string>
  existingFenceSet: Set<string>
  fenceSelectableSet: Set<string>
  waterways?: ReadonlyMap<string, 'river' | 'canal'>
  pendingCanalSet?: ReadonlySet<string>
  canalSelectableSet?: ReadonlySet<string>
  connectedPositionSet?: ReadonlySet<string>
  fencePlacementMode?: 'fence' | 'palisade'
  isSelectingMinor: boolean
  isSelectingOccupation: boolean
  isSelectingImprovementAny: boolean
  selectableMinorIds: Set<string>
  selectableOccupationIds: Set<string>
  cardAvailability: Record<string, boolean>
  futureCardResources: Record<
    string,
    {
      playerId: string
      name: string
      color: PlayerState['color']
      resources: Partial<Resource>
    }[]
  >
  isInteractive: boolean
  cardPlayRequestKey?: string
  occupationHandSelection?: {
    kind: 'occupation-hand'
    selectableCards: string[]
    selectedCards: readonly string[]
  }
  highlightedHandCardId?: string
  infirmaryWorkerCount?: number
  highlightedFarmTileKeys?: ReadonlySet<string>
  highlightedFenceEdgeIds?: ReadonlySet<string>
}

export type FarmBoardActions = {
  togglePositionSelection: (tile: FarmTilePosition) => void
  toggleRoomTile: (tile: FarmTilePosition) => void
  toggleStableTile: (tile: FarmTilePosition) => void
  toggleSpecialStable: (tile: FarmTilePosition) => void
  togglePlowTile: (tile: FarmTilePosition) => void
  updateSowSelection: (tile: FarmTilePosition, value: string) => void
  toggleFenceEdge: (edgeId: string) => void
  toggleCanalEdge?: (edgeId: string) => void
  adjustReorgAnimal: (
    zoneId: string,
    animalType: AnimalType,
    delta: number,
  ) => void
  confirmAnimalReorg: () => void
  cancelAnimalDiscardPrompt: () => void
  setViewPlayerId: (value: string) => void
  resolveChoice: (value: string) => void
  playCardChoice?: (value: string) => CardPlayOutcome
  toggleOccupationCard?: (cardId: string) => void
}

export type FarmBoardProps = {
  view: FarmBoardView
  actions: FarmBoardActions
  inlineCardStats?: boolean
  handOutlet?: HTMLElement | null
  improvementSupply?: ReactNode
  showHand?: boolean
}

type TooltipPosition = {
  top: number
  left: number
}

const PlayedCardStatsContent = ({
  locale,
  statsLines,
}: {
  locale: Locale
  statsLines: CardStatLine[]
}) => (
  <>
    {statsLines.map((line) => (
      <div key={line.key} className="played-card-stats-section">
        <div className="played-card-stats-label">{t(locale, line.labelKey)}</div>
        {line.resources ? (
          <ResourceLine
            locale={locale}
            resources={{ ...emptyResources, ...line.resources }}
            className="played-card-stats-line"
          />
        ) : line.value !== undefined ? (
          <div className="played-card-stats-value">{line.value}</div>
        ) : null}
      </div>
    ))}
  </>
)

const PlayedCardStats = memo(function PlayedCardStats({
  locale,
  rawId,
  cardType,
  cardInfobox,
  devMode,
  futureEntries,
  displayCounters,
  resourceStats,
  stack,
  resourceGroups = [],
  cardStacks,
  cardStackSelectionTiles,
  selectedPositionKeys,
  togglePositionSelection,
  heldWorkerId,
  pledgedBy,
  playerColor,
  inlineStats,
}: {
  content: ReturnType<typeof boardContent>
  locale: Locale
  rawId: string
  cardType: CardType
  cardInfobox?: string
  pledgedBy?: string
  devMode: boolean
  futureEntries: {
    playerId: string
    name: string
    color: PlayerState['color']
    resources: Partial<Resource>
  }[]
  displayCounters: Record<string, number>
  resourceStats?: CardResourceStats
  stack: string[]
  resourceGroups: NonNullable<CardStatePresentation['resourceGroups']>
  cardStacks?: CropStack[] | null
  cardStackSelectionTiles?: (FarmTilePosition | null)[]
  selectedPositionKeys?: ReadonlySet<string>
  togglePositionSelection?: (tile: FarmTilePosition) => void
  heldWorkerId?: string
  playerColor?: PlayerState['color']
  inlineStats: boolean
}) {
  const [open, setOpen] = useState(false)
  const [tooltipPosition, setTooltipPosition] = useState<TooltipPosition | null>(null)
  const triggerRef = useRef<HTMLDivElement | null>(null)
  const tooltipRef = useRef<HTMLDivElement | null>(null)
  const bonusVp = displayCounters.bonusVp ?? 0
  const visibleCounters = Object.fromEntries(
    Object.entries(displayCounters).filter(([key]) => key !== 'bonusVp'),
  )
  const hasCardStacks = !!cardStacks && cardStacks.some((s) => s.remaining > 0)
  const hasCounters = Object.keys(visibleCounters).length > 0 || bonusVp > 0 || stack.length > 0 || resourceGroups.length > 0 || hasCardStacks
  const statsLines = formatCardStatsLines(resourceStats, rawId, locale)
  const hasResourceStats = statsLines.length > 0
  const statsTitle = getCardDisplayName(locale, rawId)

  useLayoutEffect(() => {
    if (!open || !hasResourceStats) return

    const updatePosition = () => {
      if (!triggerRef.current || !tooltipRef.current) return

      const margin = 12
      const gap = 10
      const triggerRect = triggerRef.current.getBoundingClientRect()
      const tooltipRect = tooltipRef.current.getBoundingClientRect()

      let left = triggerRect.left + triggerRect.width / 2 - tooltipRect.width / 2
      left = Math.max(margin, Math.min(left, window.innerWidth - tooltipRect.width - margin))

      let top = triggerRect.top - tooltipRect.height - gap
      if (top < margin) {
        top = triggerRect.bottom + gap
      }
      if (top + tooltipRect.height > window.innerHeight - margin) {
        top = Math.max(margin, window.innerHeight - tooltipRect.height - margin)
      }

      setTooltipPosition({ top, left })
    }

    updatePosition()
    window.addEventListener('resize', updatePosition)
    window.addEventListener('scroll', updatePosition, true)

    return () => {
      window.removeEventListener('resize', updatePosition)
      window.removeEventListener('scroll', updatePosition, true)
    }
  }, [open, hasResourceStats])

  return (
    <div
      ref={triggerRef}
      className={`played-card-wrapper${hasResourceStats ? ' has-stats' : ''}`}
      tabIndex={hasResourceStats ? 0 : undefined}
      onMouseEnter={() => hasResourceStats && setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => hasResourceStats && setOpen(true)}
      onBlur={() => setOpen(false)}
    >
      <PlayerCard
        locale={locale}
        cardId={rawId}
        cardType={cardType}
        infobox={cardInfobox}
        pledgedBy={pledgedBy}
        devMode={devMode}
      />
      {inlineStats && hasResourceStats ? (
        <div className="played-card-stats-inline">
          <PlayedCardStatsContent
            locale={locale}
            statsLines={statsLines}
          />
        </div>
      ) : null}
      {futureEntries.length > 0 || hasCounters ? (
        <div className="card-future">
          {bonusVp > 0 ? (
            <div
              className="resource-chip resource-bonusVp"
              title={t(locale, 'ui.cardStats.bonusVp')}
            >
              <span className="res-icon res-icon-bonusVp" />
              <span className="resource-chip-count">{bonusVp}</span>
            </div>
          ) : null}
          {Object.entries(visibleCounters).map(([resKey, count]) => {
            if (count <= 0) return null
            const isKnownResource = resKey in emptyResources
            const label = isKnownResource
              ? `${count} ${t(locale, `resources.${resKey}`)}`
              : cardCounterLabel(locale, resKey, count)
            return (
              <div
                key={`state-${rawId}-${resKey}`}
                className={isKnownResource ? `resource-chip resource-${resKey}` : 'card-future-item'}
                title={label}
              >
                {isKnownResource ? (
                  <>
                    <span className={`res-icon res-icon-${resKey}`} />
                    <span className="resource-chip-count">{count}</span>
                  </>
                ) : (
                  <span className="resource-chip-text">{label}</span>
                )}
              </div>
            )
          })}
          {stack.length > 0 && (
            <div className="card-stack">
              {[...stack].reverse().map((res, i) => (
                <CardStackItem
                  key={`stack-${i}`}
                  item={res}
                  index={i}
                  stackSize={stack.length}
                />
              ))}
            </div>
          )}
          {resourceGroups.length > 0 && (
            <div className="card-stack card-resource-groups">
              {resourceGroups.map((resources, index) => (
                <span className="card-stack-pair" key={`group-${index}`}>
                  {Object.entries(resources).map(([resource, amount]) => (
                    <span key={resource}>
                      <span className={`res-icon res-icon-${resource}`} />
                      {amount && amount > 1 ? <span>{amount}</span> : null}
                    </span>
                  ))}
                </span>
              ))}
            </div>
          )}
          {hasCardStacks && cardStacks && (
            <FieldCropStack
              locale={locale}
              stacks={cardStacks}
              selectionTiles={cardStackSelectionTiles}
              selectedPositionKeys={selectedPositionKeys}
              onToggle={togglePositionSelection}
            />
          )}
          {futureEntries.map((entry, entryIndex) => {
            const label = formatResources(
              locale,
              { ...emptyResources, ...entry.resources },
              true,
            )
            return (
              <div
                key={`future-${rawId}-${entry.playerId}-${entryIndex}`}
                className="card-future-item"
                title={`${entry.name}: ${label}`}
              >
                <span className={`card-future-dot meeple-${entry.color}`} />
                <ResourceLine
                  locale={locale}
                  resources={{ ...emptyResources, ...entry.resources }}
                  className="card-future-text"
                />
              </div>
            )
          })}
        </div>
      ) : null}
      {heldWorkerId ? (
        <div
          className={`action-farmer action-farmer-${playerColor ?? 'red'} held-worker-marker`}
          data-testid={`played-card-held-worker-${rawId}`}
          title={t(locale, 'ui.heldWorkerOnCard')}
        />
      ) : null}
      {open && hasResourceStats ? (
        <div
          ref={tooltipRef}
          className="played-card-stats-tooltip"
          role="tooltip"
          style={{
            top: tooltipPosition?.top ?? -9999,
            left: tooltipPosition?.left ?? -9999,
          }}
        >
          <div className="played-card-stats-title">{statsTitle}</div>
          <PlayedCardStatsContent
            locale={locale}
            statsLines={statsLines}
          />
        </div>
      ) : null}
    </div>
  )
}, sameBoardInput)

const ParentCardTile = ({
  locale,
  id,
  infobox,
  completedTier,
  devMode,
}: {
  locale: Locale
  id: ParentCardId
  infobox?: string
  completedTier?: 1 | 2 | 3
  devMode: boolean
}) => {
  return (
    <CardWithCopy
      locale={locale}
      cardId={id}
      devMode={devMode}
      className="parent-card-tile"
      previewCard={(
        <ParentCardFace
          id={id}
          locale={locale}
          infobox={infobox}
          completedTier={completedTier}
        />
      )}
      previewWidth={PARENT_CARD_PREVIEW_WIDTH}
      previewHeight={PARENT_CARD_PREVIEW_HEIGHT}
      previewClassName="parent-card-hover-preview"
      data-card-id={id}
    >
      <ParentCardFace
        id={id}
        locale={locale}
        infobox={infobox}
        completedTier={completedTier}
      />
    </CardWithCopy>
  )
}

export const FarmBoard = ({ view, actions, inlineCardStats = false, handOutlet, improvementSupply, showHand = true }: FarmBoardProps) => {
  const {
    locale,
    players,
    currentPlayer,
    displayPlayer,
    visiblePlayerIds,
    activePlayerId,
    turnPlayerId: respondingPlayerId,
    playerPanelSummary,
    harvest,
    currentStartPlayerId,
    nextStartPlayerId,
    farmCells,
    farmGridColumns = 11,
    specialStableSelectableSet,
    pendingSpecialStableKey,
    builtSpecialStableKeys,
    plowSelectableSet,
    pendingPlowTile,
    pendingPositionSelections,
    pendingSowSelections,
    sowRemaining,
    extraSowTargets,
    cardFieldTargets = [],
    pastureTiles,
    pastureDisplayMap,
    pastureCapacityMap,
    houseDisplayMap,
    stableDisplayMap,
    cardDisplayMap = new Map(),
    farmCardDisplayMap = new Map<string, CardAnimalDisplay[]>(),
    borrowedPlayedCardDisplays = [],
    publicCardMarkers = [],
    parentCardDisplays = [],
    playedCardDisplays = [],
    isReorgActive,
    animalReorg,
    reorgRemaining,
    pendingFenceSet,
    pendingFenceSourceMap,
    pendingPalisadeSet,
    existingFenceSet,
    fenceSelectableSet,
    waterways,
    pendingCanalSet,
    canalSelectableSet,
    connectedPositionSet,
    fencePlacementMode,
    isSelectingMinor,
    isSelectingOccupation,
    isSelectingImprovementAny,
    selectableMinorIds,
    selectableOccupationIds,
    cardAvailability,
    futureCardResources,
    devMode,
    isInteractive,
    cardPlayRequestKey,
    occupationHandSelection,
    highlightedHandCardId,
    infirmaryWorkerCount,
    highlightedFarmTileKeys = new Set<string>(),
    highlightedFenceEdgeIds = new Set<string>(),
  } = view
  const {
    togglePositionSelection,
    toggleRoomTile,
    toggleStableTile,
    toggleSpecialStable,
    togglePlowTile,
    updateSowSelection,
    toggleFenceEdge,
    toggleCanalEdge,
    adjustReorgAnimal,
    setViewPlayerId,
    resolveChoice,
    toggleOccupationCard,
  } = actions
  const activeFarmPlayerId = activePlayerId ?? currentPlayer.id
  const turnPlayerId = respondingPlayerId ?? currentPlayer.id
  const canInteractHand = displayPlayer.id === activeFarmPlayerId && isInteractive
  const playCardChoice = actions.playCardChoice ?? resolveChoice
  const summary = playerPanelSummary
  const pendingGuests = summary.guests?.pending ?? 0
  const farmContainerRef = useRef<HTMLDivElement>(null)
  const measuredFarmWidth = useElementWidth(farmContainerRef,
    !globalThis.CSS?.supports?.('width', '1cqw'))
  const gridColumns = Math.max(1, farmGridColumns)
  const farmGridRows = Math.max(1, Math.ceil(farmCells.length / gridColumns))
  const riverEdges = [...waterways ?? []].filter(([, water]) => water === 'river').map(([edge]) => edge)
  const joints = canalJoints([
    ...[...waterways ?? []].filter(([, water]) => water === 'canal').map(([edge]) => edge),
    ...isInteractive ? pendingCanalSet ?? [] : [],
  ], riverEdges)
  const riverCell = farmCells.findIndex(cell => cell.fenceId !== undefined && riverEdges.includes(cell.fenceId))
  const fenceWidths = Math.ceil(gridColumns / 2) + (riverCell < 0 ? 0 : 1)
  const farmGridStyle: CSSProperties & { '--farm-grid-ratio': string; '--farm-grid-row-ratio': string; '--farm-container-width'?: string } = {
    '--farm-container-width': measuredFarmWidth === undefined ? undefined : `${measuredFarmWidth}px`,
    '--farm-grid-ratio': `${Math.floor(gridColumns / 2) + fenceWidths * 18 / 110}`,
    '--farm-grid-row-ratio': `${Math.floor(farmGridRows / 2) + Math.ceil(farmGridRows / 2) * 18 / 110}`,
    gridTemplateColumns: Array.from({ length: gridColumns }, (_, index) =>
      index % 2 === 1 ? 'var(--tile)' : index === riverCell % gridColumns ? 'calc(var(--fence) * 2)' : 'var(--fence)',
    ).join(' '),
    gridTemplateRows: Array.from({ length: farmGridRows }, (_, index) =>
      index % 2 === 0 ? 'var(--fence)' : 'var(--tile)',
    ).join(' '),
    maxWidth: `calc(var(--tile) * ${Math.floor(gridColumns / 2)} + var(--fence) * ${fenceWidths} + 2px)`,
  }
  const roomIconClass = `res-icon-room-${displayPlayer.houseType}`
  const compactLabels = { "family": translateMessage(locale, "ui.copy.components_board_FarmBoard.family_capacity_cba19b"), "rooms": translateMessage(locale, "ui.copy.components_board_FarmBoard.rooms_ab0d1a"), "housing": translateMessage(locale, "ui.copy.components_board_FarmBoard.housing_capacity_9ccd49"), "fields": translateMessage(locale, "ui.copy.components_board_FarmBoard.fields_839fcb"), "fence": translateMessage(locale, "ui.copy.components_board_FarmBoard.fence_capacity_fc820c"), "stable": translateMessage(locale, "ui.copy.components_board_FarmBoard.stable_supply_516fd2"), "infirmary": translateMessage(locale, "ui.copy.components_board_FarmBoard.infirmary_workers_e1198a") }

  const renderHarvestResource = (resource: 'food' | 'fuel') => {
    const held = displayPlayer.resources[resource] ?? 0
    return (
      <CompactResourceItem
        iconClass={`res-icon-${resource}`}
        value={harvest?.requirements ? <HarvestNeedAmount resource={resource} held={held} needs={harvest} /> : held}
        label={harvest ? harvestNeedLabel(locale, resource, held, harvest) : `${t(locale, `resources.${resource}`)}: ${held}`}
      />
    )
  }

  const renderPlayedCardReorg = (cardDisplay: CardAnimalDisplay) => (
    <div className="played-card-reorg">
      <AnimalCount
        count={cardDisplay.animalCount}
        animalType={cardDisplay.animalType}
        animalCounts={cardDisplay.animalCounts}
        capacity={cardDisplay.capacity}
      />
      <div className="pasture-controls">
        {ANIMAL_CONTROL_TYPES.filter(animalType =>
          (!cardDisplay.allowedAnimalType || cardDisplay.allowedAnimalType === animalType) &&
          (!cardDisplay.allowedAnimalTypes || cardDisplay.allowedAnimalTypes.includes(animalType)) ||
          (cardDisplay.animalCounts?.[animalType] ?? (cardDisplay.animalType === animalType ? cardDisplay.animalCount : 0)) > 0,
        ).map((animalType) => {
          const cardAnimalCounts = cardDisplay.animalCounts ?? {}
          const count =
            cardAnimalCounts[animalType] ??
            (cardDisplay.animalType === animalType ? cardDisplay.animalCount : 0)
          const totalCount = sumAnimalCounts(cardAnimalCounts) || cardDisplay.animalCount
          const canDecrease = count > 0
          const canIncrease =
            (reorgRemaining?.[animalType] ?? 0) > 0 &&
            cardDisplay.capacity > 0 &&
            totalCount < cardDisplay.capacity &&
            (!cardDisplay.allowedAnimalType || cardDisplay.allowedAnimalType === animalType) &&
            (!cardDisplay.allowedAnimalTypes || cardDisplay.allowedAnimalTypes.includes(animalType)) &&
            (cardDisplay.allowedAnimalType === null || !cardDisplay.animalType || cardDisplay.animalType === animalType) &&
            !wouldExceedZoneOccupancyLimit(animalReorg?.zones ?? [], cardDisplay.zoneId)
          return (
            <div key={animalType} className="pasture-control-row">
              <span className="pasture-control-label">
                {t(locale, `resources.${animalType}`)}
              </span>
              <button
                type="button"
                aria-label={t(locale, 'ui.reorgRemoveAnimal', { animal: t(locale, `resources.${animalType}`) })}
                onClick={() =>
                  adjustReorgAnimal(cardDisplay.zoneId, animalType, -1)
                }
                disabled={!isInteractive || !canDecrease}
              >
                -
              </button>
              <span className="pasture-control-value">{count}</span>
              <button
                type="button"
                aria-label={t(locale, 'ui.reorgAddAnimal', { animal: t(locale, `resources.${animalType}`) })}
                onClick={() =>
                  adjustReorgAnimal(cardDisplay.zoneId, animalType, 1)
                }
                disabled={!isInteractive || !canIncrease}
              >
                +
              </button>
            </div>
          )
        })}
      </div>
    </div>
  )

  const nearbyAnimalZones = isInteractive && isReorgActive ? (animalReorg?.zones ?? []).filter(zone =>
    zone.zoneType === 'card' && !zone.farmPosition && (!zone.animalOwnerPlayerId || zone.animalOwnerPlayerId === displayPlayer.id),
  ) : []
  const hasCardTargets = isInteractive && (extraSowTargets.length > 0 || cardFieldTargets.length > 0 || nearbyAnimalZones.length > 0)

  const content = boardContent(locale)
  const playerNames = Object.fromEntries(players.map((player, index) =>
    [player.id, getPlayerDisplayName(locale, player.name, index, player.nameIsDefault)]))
  const handVisible = visiblePlayerIds.includes(displayPlayer.id) || devMode
  const handPanel = (
    <div
      className="hand-cards"
      data-hand-anchor={handVisible ? displayPlayer.id : undefined}
      data-section-target={handVisible ? 'hand' : undefined}
    >
      <h3>{t(locale, 'ui.handCards')}</h3>

      {handVisible ? (
        <div className="hand-sections">
          <div className="hand-section occupation" data-interaction-focus="occupation-hand" data-focus-player={displayPlayer.id}>
            <div className="hand-section-title">{t(locale, 'ui.occupationCards')}</div>
            <div className="hand-row">
              {displayPlayer.occupationHand.length === 0 ? (
                <div className="hand-empty">{t(locale, 'ui.noOccupationCards')}</div>
              ) : (
                displayPlayer.occupationHand.map((cardId) => {
                  if (occupationHandSelection && canInteractHand) {
                    const isSelectable = occupationHandSelection.selectableCards.includes(cardId)
                    return (
                      <PlayerCard
                        key={`occupation-${cardId}`}
                        locale={locale}
                        cardId={cardId}
                        cardType="occupation"
                        devMode={devMode}
                        onClick={() => {
                          if (isSelectable) toggleOccupationCard?.(cardId)
                        }}
                        disabled={!isSelectable}
                        selectable={isSelectable}
                        selected={occupationHandSelection.selectedCards.includes(cardId) || highlightedHandCardId === cardId}
                      />
                    )
                  }
                  const canPlay = cardAvailability[`occupation:${cardId}`] !== false
                  const isSelectingThisHand = isSelectingOccupation
                  const isOptionSelectable =
                    !isSelectingThisHand || selectableOccupationIds.has(cardId)
                  const canInteract = isSelectingThisHand
                    ? canInteractHand && isOptionSelectable
                    : canInteractHand && canPlay && isOptionSelectable
                  return (
                    <PlayerCard
                      key={`occupation-${cardId}`}
                      locale={locale}
                      cardId={cardId}
                      cardType="occupation"
                      devMode={devMode}
                      onClick={() => {
                        if (isSelectingOccupation && canInteract) {
                          return playCardChoice(cardId)
                        }
                      }}
                      disabled={
                        isSelectingThisHand
                          ? !canInteractHand || !isOptionSelectable
                          : !canInteractHand || !canPlay || !isOptionSelectable
                      }
                      selectable={isSelectingOccupation && canInteract}
                      touchInteraction={isSelectingOccupation && cardPlayRequestKey
                        ? { kind: 'play', requestKey: cardPlayRequestKey }
                        : { kind: 'inspect' }}
                      selected={highlightedHandCardId === cardId}
                    />
                  )
                })
              )}
            </div>
          </div>
          <div className="hand-section minor" data-interaction-focus="minor-hand" data-focus-player={displayPlayer.id}>
            <div className="hand-section-title">{t(locale, 'ui.minorCards')}</div>
            {improvementSupply}
            <div className="hand-row">
              {displayPlayer.minorHand.length === 0 ? (
                <div className="hand-empty">{t(locale, 'ui.noHandCards')}</div>
              ) : (
                displayPlayer.minorHand.map((cardId) => {
                  const canPlay = cardAvailability[`minor:${cardId}`] !== false
                  const isSelectingThisHand =
                    isSelectingMinor || isSelectingImprovementAny
                  const isOptionSelectable =
                    !isSelectingThisHand ||
                    selectableMinorIds.has(cardId)
                  const canInteract = isSelectingThisHand
                    ? canInteractHand && isOptionSelectable
                    : canInteractHand && canPlay && isOptionSelectable
                  const canSelect =
                    isSelectingThisHand && canInteract
                  return (
                    <PlayerCard
                      key={`hand-${cardId}`}
                      locale={locale}
                      cardId={cardId}
                      cardType="minor"
                      devMode={devMode}
                      onClick={() => {
                        if (canSelect) {
                          return playCardChoice(cardId)
                        }
                      }}
                      disabled={
                        isSelectingThisHand
                          ? !canInteractHand || !isOptionSelectable
                          : !canInteractHand || !canPlay || !isOptionSelectable
                      }
                      selectable={canSelect}
                      touchInteraction={isSelectingThisHand && cardPlayRequestKey
                        ? { kind: 'play', requestKey: cardPlayRequestKey }
                        : { kind: 'inspect' }}
                      selected={highlightedHandCardId === cardId}
                    />
                  )
                })
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="hand-hidden">{t(locale, 'ui.handHidden')}</div>
      )}
    </div>
  )

  return (
    <section className="center">
    <div className="farm-header">
      <div>
        <h2>{t(locale, 'ui.farmTitle')}</h2>
        <div className="player-summary">{getPlayerDisplayName(locale, displayPlayer.name, players.findIndex((player) => player.id === displayPlayer.id), displayPlayer.nameIsDefault)}</div>
        <div className="player-resources-compact" data-player-resource-anchor={displayPlayer.id}>
          <span className="res-compact-group">
            <CompactResourceItem iconClass="res-icon-wood" value={displayPlayer.resources.wood} label={`${t(locale, 'resources.wood')}: ${displayPlayer.resources.wood}`} />
            <CompactResourceItem iconClass="res-icon-clay" value={displayPlayer.resources.clay} label={`${t(locale, 'resources.clay')}: ${displayPlayer.resources.clay}`} />
            <CompactResourceItem iconClass="res-icon-reed" value={displayPlayer.resources.reed} label={`${t(locale, 'resources.reed')}: ${displayPlayer.resources.reed}`} />
            <CompactResourceItem iconClass="res-icon-stone" value={displayPlayer.resources.stone} label={`${t(locale, 'resources.stone')}: ${displayPlayer.resources.stone}`} />
            <CompactResourceItem iconClass="res-icon-grain" value={displayPlayer.resources.grain} label={`${t(locale, 'resources.grain')}: ${displayPlayer.resources.grain}`} />
            <CompactResourceItem iconClass="res-icon-vegetable" value={displayPlayer.resources.vegetable} label={`${t(locale, 'resources.vegetable')}: ${displayPlayer.resources.vegetable}`} />
          </span>
          <span className="res-compact-divider" />
          <span className="res-compact-group">
            {renderHarvestResource('food')}
            <CompactResourceItem iconClass="res-icon-sheep" value={displayPlayer.resources.sheep} label={`${t(locale, 'resources.sheep')}: ${displayPlayer.resources.sheep}`} />
            <CompactResourceItem iconClass="res-icon-boar" value={displayPlayer.resources.boar} label={`${t(locale, 'resources.boar')}: ${displayPlayer.resources.boar}`} />
            <CompactResourceItem iconClass="res-icon-cattle" value={displayPlayer.resources.cattle} label={`${t(locale, 'resources.cattle')}: ${displayPlayer.resources.cattle}`} />
            <CompactResourceItem iconClass="res-icon-begging" value={displayPlayer.resources.begging} label={`${t(locale, 'resources.begging')}: ${displayPlayer.resources.begging}`} />
          </span>
          {displayPlayer.resources.fuel !== undefined || displayPlayer.resources.horse !== undefined ? (<>
            <span className="res-compact-divider" />
            <span className="res-compact-group">
              {renderHarvestResource('fuel')}
              <CompactResourceItem iconClass="res-icon-horse" value={displayPlayer.resources.horse ?? 0} label={`${t(locale, 'resources.horse')}: ${displayPlayer.resources.horse ?? 0}`} />
            </span>
          </>) : null}
          {displayPlayer.resources.fruit !== undefined ? (<>
            <span className="res-compact-divider" />
            <span className="res-compact-group">
              <CompactResourceItem iconClass="res-icon-fruit" value={displayPlayer.resources.fruit} label={`${t(locale, 'resources.fruit')}: ${displayPlayer.resources.fruit}`} />
              <CompactResourceItem iconClass="res-icon-cider" value={displayPlayer.resources.cider ?? 0} label={`${t(locale, 'resources.cider')}: ${displayPlayer.resources.cider ?? 0}`} />
            </span>
          </>) : null}
          <span className="res-compact-divider" />
          <span className="res-compact-group">
            {summary.workers ? (
              <span
                role="img"
                title={`${t(locale, 'ui.workers')}: ${summary.workers.available}`}
                className={`res-compact-item ${summary.workers.available === 0 ? 'is-zero' : 'is-nonzero'}`}
                data-testid="player-available-workers"
              >
                <WorkerIcons color={displayPlayer.color} count={summary.workers.available} />
              </span>
            ) : null}
            <CompactResourceItem iconClass="res-icon-child" value={`${summary.family.used}/${summary.family.limit}`} label={`${compactLabels.family}: ${summary.family.used}/${summary.family.limit}`} />
            {pendingGuests > 0 ? (
              <span
                role="img"
                title={t(locale, 'ui.guest.pending', { count: pendingGuests })}
                className="res-compact-item is-nonzero"
                data-testid="player-pending-guests"
              >
                <GuestIcon />
                <span className="res-compact-num">{pendingGuests}</span>
              </span>
            ) : null}
            {typeof infirmaryWorkerCount === 'number' ? (
              <CompactResourceItem iconClass="res-icon-infirmary-worker res-icon-child-free" value={infirmaryWorkerCount} label={`${compactLabels.infirmary}: ${infirmaryWorkerCount}`} />
            ) : null}
            <CompactResourceItem iconClass={roomIconClass} value={summary.rooms.count} label={`${compactLabels.rooms}: ${summary.rooms.count}`} />
            <CompactResourceItem iconClass="res-icon-child-free" value={summary.housingCapacity.value} label={`${compactLabels.housing}: ${summary.housingCapacity.value}`} />
            <CompactResourceItem iconClass="res-icon-field" value={displayPlayer.fields.length} label={`${compactLabels.fields}: ${displayPlayer.fields.length}`} />
            <CompactResourceItem iconClass="res-icon-fence-icon" value={`${summary.fence.used}/${summary.fence.limit}`} label={`${compactLabels.fence}: ${summary.fence.used}/${summary.fence.limit}`} />
            <CompactResourceItem iconClass="res-icon-barn" value={`${summary.stable.used}/${summary.stable.limit}`} label={`${compactLabels.stable}: ${summary.stable.used}/${summary.stable.limit}`} />
          </span>
          {publicCardMarkers.length > 0 ? (<>
            <span className="res-compact-divider" />
            <span className="player-public-card-markers" data-testid="player-public-card-markers">
              {publicCardMarkers.map((marker) => {
                const translated = marker.labelKey ? t(locale, marker.labelKey) : marker.label
                const label = translated === marker.labelKey ? marker.label : translated
                return (
                  <span
                    key={`${marker.cardId}-${marker.id}`}
                    className="public-card-marker"
                    data-testid={`public-card-marker-${marker.sourceCardId}-${marker.id}`}
                    title={marker.score ? `${label} ${marker.score > 0 ? '+' : ''}${marker.score}` : label}
                  >
                    <span className="public-card-marker-label">{label}</span>
                    {marker.score ? (
                      <span className="public-card-marker-score">{marker.score > 0 ? `+${marker.score}` : marker.score}</span>
                    ) : null}
                  </span>
                )
              })}
            </span>
          </>) : null}
        </div>
      </div>
      <div className="player-tabs-container">
        <div className="player-tabs">
          {players.map((player, index) => (
            <button
              key={player.id}
              type="button"
              className={`player-tab${player.id === displayPlayer.id ? ' active' : ''}${turnPlayerId === player.id ? ' is-current-turn' : ''}`}
              aria-pressed={player.id === displayPlayer.id}
              aria-current={turnPlayerId === player.id ? 'true' : undefined}
              onClick={() => setViewPlayerId(player.id)}
            >
              <span className="player-tab-label">
                {getPlayerDisplayName(locale, player.name, index, player.nameIsDefault)}
                {turnPlayerId === player.id ? (
                  <span
                    className="turn-marker"
                    title={t(locale, 'ui.currentPlayer')}
                    aria-label={t(locale, 'ui.currentPlayer')}
                  >
                    ◀
                  </span>
                ) : null}
                {currentStartPlayerId === player.id ? (
                  <span
                    className="start-marker current"
                    title={t(locale, 'ui.startPlayer')}
                  >
                    ★
                  </span>
                ) : null}
                {nextStartPlayerId === player.id ? (
                  <span
                    className="start-marker next"
                    title={t(locale, 'ui.nextStartPlayer')}
                  >
                    ➜
                  </span>
                ) : null}
              </span>
            </button>
          ))}
        </div>
        <div className="player-tabs-legend">
          <div className="legend-item">
            <span className="turn-marker">◀</span>
            <span className="legend-text">{t(locale, 'ui.legendActive')}</span>
          </div>
          <div className="legend-item">
            <span className="start-marker current">★</span>
            <span className="legend-text">{t(locale, 'ui.legendStart')}</span>
          </div>
          <div className="legend-item">
            <span className="start-marker next">➜</span>
            <span className="legend-text">{t(locale, 'ui.legendNextStart')}</span>
          </div>
        </div>
      </div>
    </div>
    <div className={`farm-operation-area${hasCardTargets ? ' farm-operation-area--with-card-targets' : ''}`}
      data-interaction-focus="farm" data-focus-player={displayPlayer.id}>
    <div className="farm-operation-grid" ref={farmContainerRef}>
    <div className="farm-grid" style={farmGridStyle}>
      {farmCells.map((cell, cellIndex) => {
        if (cell.type === 'void') {
          return <div key={cell.key} className="farm-cell farm-void" />
        }
        if (cell.type === 'tile') {
          const gridRow = Math.floor(cellIndex / gridColumns)
          const gridCol = cellIndex % gridColumns
          const holderBoundsStyle: CSSProperties & { '--farm-holder-space-above': string; '--farm-holder-space-left': string } = {
            '--farm-holder-space-above': `calc(var(--tile) * ${Math.ceil(gridRow / 2)} + var(--fence) * ${Math.ceil((gridRow + 1) / 2)} - var(--tile) * 0.04)`,
            '--farm-holder-space-left': `calc(var(--tile) * ${Math.ceil(gridCol / 2)} + var(--fence) * ${Math.ceil((gridCol + 1) / 2)} - var(--tile) * 0.04)`,
          }
          const tileRow = cell.tileRow ?? 0
          const tileCol = cell.tileCol ?? 0
          const tileKey = cell.tileKey ?? `${tileRow}-${tileCol}`
          const isRoom = !!cell.isRoom
          const isField = !!cell.isField
          const isStable = !!cell.isStable
          const terrain = cell.terrain
          const terrainMarkers = cell.terrainMarkers ?? []
          const arrowMarker = terrainMarkers.find((marker) => marker.kind === 'arrow')
          const goodsMarkers = terrainMarkers.filter((marker) => marker.resources || marker.bonusVp)
          const terrainLabel =
            terrain?.kind === 'forest'
              ? t(locale, 'ui.tileForest')
              : terrain?.kind === 'moor'
                ? t(locale, 'ui.tileMoor')
                : null
          const isRoomSelectable =
            isInteractive && !!cell.isRoomSelectable
          const isRoomSelected = isInteractive && !!cell.isPendingRoom
          const isStableSelected = isInteractive && !!cell.isPendingStable
          const isStableSelectable = isInteractive && !!cell.isStableSelectable
          const isPlowSelectable =
            isInteractive && plowSelectableSet.has(tileKey)
          const isPlowSelected =
            isInteractive && pendingPlowTile
            ? `${pendingPlowTile.row}-${pendingPlowTile.col}` === tileKey
            : false
          const isFieldSelectable = isInteractive && !!cell.isPositionSelectable && connectedPositionSet?.has(tileKey) !== false
          const isFieldSelected = isInteractive && pendingPositionSelections.has(tileKey)
          const isTileSelectable =
            isRoomSelectable || isPlowSelectable || isStableSelectable || isFieldSelectable
          const isTileSelected =
            isRoomSelected || isPlowSelected || isStableSelected || isFieldSelected
          const isTileLocked = !!cell.isLocked
          const fieldInfo = cell.fieldInfo
          const cropStack =
            fieldInfo && fieldInfo.stacks.length > 0
              ? (
                  <FieldCropStack
                    locale={locale}
                    stacks={fieldInfo.stacks}
                    food={fieldInfo.food}
                  />
                )
              : null
          const allowedSowCrops = cell.sowSelectableCrops ?? []
          const isSowSelectable = isInteractive && allowedSowCrops.length > 0
          const currentSowChoice = isInteractive ? (pendingSowSelections[tileKey] ?? '') : ''
          const pastureInfo = pastureTiles.get(tileKey)
          const pastureDisplay = pastureInfo
            ? pastureDisplayMap.get(pastureInfo.pastureId)
            : null
          const pastureZone = {
            capacity: pastureDisplay?.capacity ?? pastureCapacityMap.get(pastureInfo?.pastureId ?? '') ?? 0,
            reservedCapacity: pastureDisplay?.reservedCapacity,
          }
          const pastureAnimalType = pastureDisplay?.animalType ?? null
          const pastureAnimalCount = pastureDisplay?.animalCount ?? 0
          const pastureAnimalCounts = pastureDisplay?.animalCounts
          const pastureCountOf = (animalType: AnimalType) => pastureAnimalCounts
            ? Math.max(0, pastureAnimalCounts[animalType] ?? 0)
            : pastureAnimalType === animalType ? pastureAnimalCount : 0
          const pastureCounts = Object.fromEntries(ANIMAL_CONTROL_TYPES.map((animalType) => [animalType, pastureCountOf(animalType)]))
          const pastureSpecies = ANIMAL_CONTROL_TYPES.filter((animalType) => pastureCountOf(animalType) > 0).length
          const pastureMixes = pastureDisplay?.allowedAnimalType === null
          const houseDisplay = houseDisplayMap.get(tileKey)
          const houseLabel =
            houseDisplay !== undefined
              ? houseDisplay.animalCount > 0
                ? `${houseDisplay.animalCount}${t(
                    locale,
                    `resources.${houseDisplay.animalType}`,
                  )}/1`
                : '0/1'
              : null
          const stableDisplay = stableDisplayMap.get(tileKey)
          const stableCounts = stableDisplay?.animalType ? { [stableDisplay.animalType]: stableDisplay.animalCount } : {}
          const stableCapacity = stableDisplay ? currentZoneCapacity(stableDisplay, stableCounts) : 0
          const farmCardDisplays = farmCardDisplayMap.get(tileKey)
          const stableLabel = stableDisplay
            ? stableDisplay.animalType
              ? `${stableDisplay.animalCount}${t(
                  locale,
                  `resources.${stableDisplay.animalType}`,
                )}/${stableCapacity}`
              : `0/${stableCapacity}`
            : null
          const tileLabel = isRoom
            ? displayPlayer.houseType === 'clay'
              ? t(locale, 'ui.houseClay')
              : displayPlayer.houseType === 'stone'
                ? t(locale, 'ui.houseStone')
                : t(locale, 'ui.houseWood')
            : isField
              ? t(locale, 'ui.tileField')
              : isStable
                ? t(locale, 'ui.tileStable')
                : cell.treeWood
                  ? t(locale, 'ui.tileFruitTree', { wood: cell.treeWood })
                  : cell.mill ? millTileLabel(locale, cell.mill) : terrainLabel ?? t(locale, 'ui.tileEmpty')
          return (
            <div
              key={cell.key}
              data-farm-tile-key={tileKey}
              data-farm-tile-player={displayPlayer.id}
              style={holderBoundsStyle}
              className={`farm-cell farm-tile${
                isRoom
                  ? ' room'
                  : isField
                    ? ' field'
                    : isStable
                      ? ' stable'
                      : ''
              }${terrain ? ` farm-terrain-${terrain.kind}` : ''}${isTileLocked ? ' locked' : ''}${isTileSelectable ? ' selectable' : ''}${isFieldSelectable ? ' position-selectable' : ''}${isTileSelected ? ' selected' : ''}${isFieldSelected ? ' position-selected' : ''}${
                isStableSelectable ? ' stable-selectable' : ''
              }${isStableSelected ? ' stable-selected' : ''}${highlightedFarmTileKeys.has(tileKey) ? ' event-highlight' : ''}`}
              title={tileLabel}
              aria-label={tileLabel}
              onClick={() => {
                if (isRoomSelectable) {
                  toggleRoomTile({ row: tileRow, col: tileCol })
                  return
                }
                if (isStableSelectable) {
                  toggleStableTile({ row: tileRow, col: tileCol })
                  return
                }
                if (isFieldSelectable) {
                  togglePositionSelection({ row: tileRow, col: tileCol })
                  return
                }
                if (isPlowSelectable) {
                  togglePlowTile({ row: tileRow, col: tileCol })
                }
              }}
            >
              <div className="farm-node-background" aria-hidden="true">
                {isRoom ? (
                  <div className={`${roomSpriteClass(displayPlayer.houseType)} ${roomLayoutClass(displayPlayer.color, tileRow, tileCol)}`} />
                ) : isField ? (
                  <div className="meeple-field" />
                ) : (
                  <FarmGroundSprite terrain={terrain?.kind} row={tileRow} col={tileCol} />
                )}
              </div>
              {isFieldSelected ? (
                <span className="farm-position-selected-icon" aria-hidden="true" />
              ) : null}
              {isStable ? (
                <div
                  className="stable-barn-icon"
                  data-player-color={displayPlayer.color}
                >
                  <span className="res-icon res-icon-barn" />
                </div>
              ) : null}
              {cell.treeWood ? (
                <div className="farm-fruit-tree" data-tree-wood={cell.treeWood} aria-hidden="true">
                  <span className="res-icon res-icon-fruit-tree" />
                  <span className="farm-fruit-tree-wood">{cell.treeWood}<span className="res-icon res-icon-wood" /></span>
                </div>
              ) : null}
              {cell.mill ? (
                <div className="farm-mill" data-mill-level={cell.mill.level} data-player-color={displayPlayer.color} aria-hidden="true"
                  style={{ backgroundImage: `url(${publicAssetUrl(millTileArtPath(cell.mill.cardId))})` }}>
                  <span className="farm-mill-level">{cell.mill.level}<span className="res-icon res-icon-canal" /></span>
                  {cell.mill.goods.length > 0 ? (
                    <span className="farm-mill-goods">
                      {cell.mill.goods.map(([good, amount]) => <span key={good}>{amount}<span className={`res-icon res-icon-${good}`} /></span>)}
                    </span>
                  ) : null}
                </div>
              ) : null}
              {isSowSelectable ? (
                <SowChoiceButtons
                  locale={locale}
                  tileKey={tileKey}
                  currentValue={currentSowChoice}
                  allowedCrops={allowedSowCrops}
                  sowRemaining={sowRemaining}
                  isInteractive={isInteractive}
                  updateSowSelection={updateSowSelection}
                  tile={{ row: tileRow, col: tileCol }}
                />
              ) : null}
              {cropStack}
              {pastureInfo?.isCorner ? (
                <div className="pasture-info">
                  <div className="pasture-count"><AnimalCount count={pastureAnimalCount} animalType={pastureAnimalType} animalCounts={pastureAnimalCounts} capacity={currentZoneCapacity(pastureZone, pastureCounts)} /></div>
                  {isReorgActive ? (
                    <div className="pasture-controls">
                      {ANIMAL_CONTROL_TYPES.map((animalType) => {
                        const count = pastureCountOf(animalType)
                        const canDecrease = count > 0
                        const canIncrease =
                          (reorgRemaining?.[animalType] ?? 0) > 0 &&
                          zoneRoomFor(pastureZone, pastureMixes ? pastureCounts : { [animalType]: count }, animalType) > 0 &&
                          (!pastureMixes || count > 0 || pastureSpecies < (pastureDisplay?.maxAnimalTypes ?? Infinity))
                        return (
                          <div key={animalType} className="pasture-control-row">
                            <span className="pasture-control-label">
                              {t(locale, `resources.${animalType}`)}
                            </span>
                            <button
                              onClick={() =>
                                adjustReorgAnimal(pastureInfo.pastureId, animalType, -1)
                              }
                              disabled={!isInteractive || !canDecrease}
                            >
                              -
                            </button>
                            <span className="pasture-control-value">{count}</span>
                            <button
                              onClick={() =>
                                adjustReorgAnimal(pastureInfo.pastureId, animalType, 1)
                              }
                              disabled={!isInteractive || !canIncrease}
                            >
                              +
                            </button>
                          </div>
                        )
                      })}
                    </div>
                  ) : null}
                </div>
              ) : null}
              {houseLabel && houseDisplay ? (
                <div className="pasture-info" data-testid={`room-animal-${tileKey}`}>
                  <div className="pasture-count"><AnimalCount count={houseDisplay.animalCount} animalType={houseDisplay.animalType} capacity={1} /></div>
                  {isReorgActive ? (
                    <div className="pasture-controls">
                      {ANIMAL_CONTROL_TYPES.map((animalType) => {
                        const count =
                          houseDisplay.animalType === animalType
                            ? houseDisplay.animalCount
                            : 0
                        const canDecrease =
                          houseDisplay.animalType === animalType && count > 0
                        const canIncrease =
                          (reorgRemaining?.[animalType] ?? 0) > 0 &&
                          (houseDisplay.animalType !== animalType || count < 1) &&
                          !wouldExceedZoneOccupancyLimit(animalReorg?.zones ?? [], `house:${tileKey}`)
                        return (
                          <div key={animalType} className="pasture-control-row">
                            <span className="pasture-control-label">
                              {t(locale, `resources.${animalType}`)}
                            </span>
                            <button
                              onClick={() =>
                                adjustReorgAnimal(`house:${tileKey}`, animalType, -1)
                              }
                              disabled={!isInteractive || !canDecrease}
                            >
                              -
                            </button>
                            <span className="pasture-control-value">{count}</span>
                            <button
                              onClick={() => adjustReorgAnimal(`house:${tileKey}`, animalType, 1)}
                              disabled={!isInteractive || !canIncrease}
                            >
                              +
                            </button>
                          </div>
                        )
                      })}
                    </div>
                  ) : null}
                </div>
              ) : null}
              {stableLabel ? (
                <div className="pasture-info">
                  <div className="pasture-count"><AnimalCount count={stableDisplay?.animalCount ?? 0} animalType={stableDisplay?.animalType ?? null} capacity={stableCapacity} /></div>
                  {isReorgActive ? (
                    <div className="pasture-controls">
                      {ANIMAL_CONTROL_TYPES.map((animalType) => {
                        const count =
                          stableDisplay?.animalType === animalType
                            ? stableDisplay.animalCount
                            : 0
                        const canDecrease =
                          stableDisplay?.animalType === animalType && count > 0
                        const canIncrease =
                          (reorgRemaining?.[animalType] ?? 0) > 0 &&
                          !!stableDisplay &&
                          zoneRoomFor(stableDisplay, stableCounts, animalType) > 0 &&
                          (!stableDisplay.animalType || stableDisplay.animalType === animalType)
                        return (
                          <div key={animalType} className="pasture-control-row">
                            <span className="pasture-control-label">
                              {t(locale, `resources.${animalType}`)}
                            </span>
                            <button
                              onClick={() =>
                                adjustReorgAnimal(`stable:${tileKey}`, animalType, -1)
                              }
                              disabled={!isInteractive || !canDecrease}
                            >
                              -
                            </button>
                            <span className="pasture-control-value">{count}</span>
                            <button
                              onClick={() =>
                                adjustReorgAnimal(`stable:${tileKey}`, animalType, 1)
                              }
                              disabled={!isInteractive || !canIncrease}
                            >
                              +
                            </button>
                          </div>
                        )
                      })}
                    </div>
                  ) : null}
                </div>
              ) : null}
              {goodsMarkers.length > 0 ? (
                <div className="farm-space-goods">
                  {goodsMarkers.map((marker, index) => (
                    <span
                      key={`${marker.sourceCard}-${index}`}
                      data-farm-space-goods={marker.sourceCard}
                      title={marker.sourceCard ? getCardDisplayName(locale, marker.sourceCard) : undefined}
                    >
                      <ResourceLine locale={locale} resources={marker.resources ?? {}} bonusVp={marker.bonusVp} />
                    </span>
                  ))}
                </div>
              ) : null}
              {terrainMarkers.map((marker, index) =>
                marker.kind === 'person' ? (
                  <div
                    key={`${marker.sourceCard}-${marker.workerId ?? index}`}
                    className={`action-farmer action-farmer-${displayPlayer.color} farm-terrain-marker-person`}
                    data-testid={`farm-terrain-marker-${marker.sourceCard}-${tileKey}`}
                  />
                ) : null,
              )}
              {arrowMarker ? (
                <div
                  className="farm-terrain-marker-arrow"
                  data-testid={`farm-terrain-marker-${arrowMarker.sourceCard}-${tileKey}`}
                  title={arrowMarker.sourceCard ? getCardDisplayName(locale, arrowMarker.sourceCard) : undefined}
                >
                  <span className="res-icon res-icon-arrow" />
                </div>
              ) : null}
              {farmCardDisplays?.length ? (
                <div className="pasture-info farm-card-reorg">
                  {farmCardDisplays.map(farmCardDisplay => (
                    <div
                      key={farmCardDisplay.zoneId}
                      data-testid={`farm-card-reorg-${farmCardDisplay.zoneId}`}
                    >
                      <div className="pasture-count">
                        <AnimalCount
                          count={farmCardDisplay.animalCount}
                          animalType={farmCardDisplay.animalType}
                          animalCounts={farmCardDisplay.animalCounts}
                          capacity={farmCardDisplay.capacity}
                        />
                      </div>
                      {farmCardDisplay.isReorgDraft ? (
                        <div className="pasture-controls">
                          {ANIMAL_CONTROL_TYPES.filter(type =>
                            farmCardDisplays.length === 1 || canCardZoneAcceptAnimal(farmCardDisplay, type)
                          ).map((animalType) => {
                            const cardAnimalCounts = farmCardDisplay.animalCounts ?? {}
                            const count =
                              cardAnimalCounts[animalType] ??
                              (farmCardDisplay.animalType === animalType ? farmCardDisplay.animalCount : 0)
                            const totalCount = sumAnimalCounts(cardAnimalCounts) || farmCardDisplay.animalCount
                            const canDecrease = count > 0
                            const canIncrease =
                              canCardZoneAcceptAnimal(farmCardDisplay, animalType) &&
                              (reorgRemaining?.[animalType] ?? 0) > 0 &&
                              farmCardDisplay.capacity > 0 &&
                              totalCount < farmCardDisplay.capacity
                            return (
                              <div key={animalType} className="pasture-control-row">
                                <span className="pasture-control-label">
                                  {t(locale, `resources.${animalType}`)}
                                </span>
                                <button
                                  onClick={() =>
                                    adjustReorgAnimal(farmCardDisplay.zoneId, animalType, -1)
                                  }
                                  disabled={!isInteractive || !canDecrease}
                                >
                                  -
                                </button>
                                <span className="pasture-control-value">{count}</span>
                                <button
                                  onClick={() =>
                                    adjustReorgAnimal(farmCardDisplay.zoneId, animalType, 1)
                                  }
                                  disabled={!isInteractive || !canIncrease}
                                >
                                  +
                                </button>
                              </div>
                            )
                          })}
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>
              ) : null}
              {isTileLocked && !arrowMarker && (
                <div className="farm-cell-locked-overlay">
                  <span className="farm-cell-lock-icon">🔒</span>
                </div>
              )}
            </div>
          )
        }
        if (cell.type === 'fence-h' || cell.type === 'fence-v') {
          const edgeId = cell.fenceId ?? ''
          const edgePosition = parseEdgeId(edgeId)
          const isExisting = edgeId && existingFenceSet.has(edgeId)
          const isPendingFence = isInteractive && edgeId && pendingFenceSet.has(edgeId)
          const isPendingPalisade =
            isInteractive && edgeId && !!pendingPalisadeSet && pendingPalisadeSet.has(edgeId)
          const isPending = isPendingFence || isPendingPalisade
          const isPendingCanal = isInteractive && !!pendingCanalSet?.has(edgeId)
          const isCanalSelectable = isInteractive && !!canalSelectableSet?.has(edgeId)
          const water = isPendingCanal ? 'pending' : waterways?.get(edgeId)
          const isActive = isExisting || isPending
          const blockedForPalisade =
            fencePlacementMode === 'palisade' && !!edgeId && !isFarmyardBorderEdge(displayPlayer, edgeId)
          const isSelectable =
            isInteractive &&
            !!edgeId &&
            !isExisting &&
            fenceSelectableSet.has(edgeId) &&
            !blockedForPalisade
          const builtSegment = isExisting && edgeId
            ? displayPlayer.fenceSegments.find((s) => s.edge === edgeId)
            : undefined
          const segmentType: 'fence' | 'palisade' | null = builtSegment
            ? builtSegment.type
            : isPendingPalisade
              ? 'palisade'
              : isPendingFence
                ? 'fence'
                : null
          const sourcePlayerId = builtSegment
            ? builtSegment.source?.kind === 'borrowed'
              ? builtSegment.source.ownerPlayerId
              : displayPlayer.id
            : isPendingFence && edgeId && pendingFenceSourceMap?.[edgeId]
              ? pendingFenceSourceMap[edgeId]
              : isPending
                ? displayPlayer.id
                : null
          const sourcePlayerColor = sourcePlayerId
            ? players.find((player) => player.id === sourcePlayerId)?.color ?? displayPlayer.color
            : undefined
          return (
            <div
              key={cell.key}
              className={`farm-cell farm-${cell.type} meeple-fence ${
                cell.type === 'fence-h' ? 'fence-hor' : 'fence-ver'
              }${isActive ? ' active' : ''}${
                isPending ? ' selected' : ''
              }${segmentType ? ' ' + segmentType : ''}${isSelectable || isCanalSelectable ? ' selectable' : ''}${blockedForPalisade ? ' palisade-disabled' : ''}${edgeId && highlightedFenceEdgeIds.has(edgeId) ? ' event-highlight' : ''}`}
              data-player-color={sourcePlayerColor}
              data-color={fenceColor(sourcePlayerColor)}
              data-fence-edge={edgeId}
              data-fence-player={displayPlayer.id}
            >
              {water ? <span className="farm-water" data-water={water} aria-hidden="true" style={water === 'river' && edgePosition
                ? { backgroundPositionY: `calc((var(--tile) + var(--fence)) * ${-edgePosition.row})` }
                : undefined} /> : null}
              {isCanalSelectable && edgePosition ? <button
                type="button"
                className="farm-fence-hit"
                aria-label={t(locale, cell.type === 'fence-h' ? 'ui.farmCanalHorizontal' : 'ui.farmCanalVertical', {
                  row: edgePosition.row + 1, col: edgePosition.col + 1,
                })}
                aria-pressed={isPendingCanal}
                onClick={() => toggleCanalEdge?.(edgeId)}
              /> : null}
              {(isSelectable || isPending) && edgePosition ? <button
                type="button"
                className="farm-fence-hit"
                aria-label={t(locale, cell.type === 'fence-h' ? 'ui.farmFenceHorizontal' : 'ui.farmFenceVertical', {
                  row: edgePosition.row + 1, col: edgePosition.col + 1,
                })}
                aria-pressed={!!isPending}
                disabled={!isSelectable}
                onClick={() => toggleFenceEdge(edgeId)}
              /> : null}
            </div>
          )
        }
        if (cell.type === 'post') {
          const postJoints = cell.postId && joints.get(cell.postId)?.map(({ open, bank }) => (
            <span key={bank ?? 'post'} className="farm-canal-joint" data-bank={bank} aria-hidden="true"
              style={{ backgroundPositionX: `${open / 15 * 100}%` }} />
          ))
          const centerTopLeft = specialStableTopLeftFromCenterKey(cell.key)
          const centerKey = centerTopLeft
            ? `${centerTopLeft.row}-${centerTopLeft.col}`
            : null
          if (centerKey && builtSpecialStableKeys.has(centerKey)) {
            return (
              <div key={cell.key} className="farm-cell farm-post">
                {postJoints}
                <div
                  className="special-stable-center-overlay special-stable-center-built"
                  data-special-stable-center-key={centerKey}
                  data-player-color={displayPlayer.color}
                  title={t(locale, 'ui.tileStable')}
                >
                  <span className="res-icon res-icon-barn special-stable-center-icon" aria-hidden="true" />
                </div>
              </div>
            )
          }
          const isSpecialStableCenter =
            isInteractive && !!centerKey && specialStableSelectableSet.has(centerKey)
          if (isSpecialStableCenter && centerTopLeft && centerKey) {
            const isCenterSelected = pendingSpecialStableKey === centerKey
            return (
              <div key={cell.key} className="farm-cell farm-post">
                {postJoints}
                <button
                  type="button"
                  className={`special-stable-center-overlay${
                    isCenterSelected
                      ? ' special-stable-center-selected'
                      : ' special-stable-center-candidate'
                  }`}
                  data-special-stable-center-key={centerKey}
                  aria-pressed={isCenterSelected}
                  title={t(locale, 'ui.tileStable')}
                  onClick={() => toggleSpecialStable(centerTopLeft)}
                />
              </div>
            )
          }
          return <div key={cell.key} className="farm-cell farm-post">{postJoints}</div>
        }
        return <div key={cell.key} className={`farm-cell farm-${cell.type}`} />
      })}
    </div>
    </div>
    {hasCardTargets ? (
      <section className="farm-card-target-tray" aria-label={t(locale, 'ui.cardTargets')}>
        <h3>{t(locale, 'ui.cardTargets')}</h3>
    {extraSowTargets.length > 0 ? (
      <div className="extra-sow-tray" aria-label="extra-sow-tray">
        <div className="extra-sow-targets">
          {(() => {
            const counts = new Map<string, number>()
            extraSowTargets.forEach((target) => {
              const src = target.sourceCard ?? ''
              counts.set(src, (counts.get(src) ?? 0) + 1)
            })
            const seen = new Map<string, number>()
            return extraSowTargets.map((target) => {
              const src = target.sourceCard ?? ''
              const idx = (seen.get(src) ?? 0) + 1
              seen.set(src, idx)
              const total = counts.get(src) ?? 1
              const baseLabel = target.sourceCard ? getCardDisplayName(locale, target.sourceCard) : target.key
              const label = total > 1 ? `${baseLabel} (${idx}/${total})` : baseLabel
              const currentSowChoice = isInteractive ? (pendingSowSelections[target.key] ?? '') : ''
              return (
                <div key={target.key} className="extra-sow-target">
                  <div className="extra-sow-label">{label}</div>
                  <SowChoiceButtons
                    locale={locale}
                    tileKey={target.key}
                    currentValue={currentSowChoice}
                    allowedCrops={target.allowedCrops}
                    sowRemaining={sowRemaining}
                    isInteractive={isInteractive}
                    updateSowSelection={updateSowSelection}
                    tile={target.tile}
                  />
                </div>
              )
            })
          })()}
        </div>
      </div>
    ) : null}
        {cardFieldTargets.map(({ tile, stacks }) => (
          <div key={positionKey(tile)} className="farm-card-field-target" data-card-field-target={positionKey(tile)}>
            <span className="farm-card-target-source">{tile.sourceCard ? getCardDisplayName(locale, tile.sourceCard) : t(locale, 'ui.fields')}</span>
            {stacks.length > 0 ? <FieldCropStack locale={locale} stacks={stacks}
              selectionTiles={stacks.map((_, index) => index === stacks.length - 1 ? tile : null)}
              selectedPositionKeys={pendingPositionSelections} onToggle={togglePositionSelection} /> : (
              <button type="button" aria-pressed={pendingPositionSelections.has(positionKey(tile))}
                data-card-field-position={positionKey(tile)} onClick={() => togglePositionSelection(tile)}>
                {t(locale, 'ui.fieldEmpty')}
              </button>
            )}
          </div>
        ))}
        {nearbyAnimalZones.map(zone => (
          <div key={zone.id} className="farm-card-animal-target" data-card-animal-zone={zone.id}>
            <div className="farm-card-target-source">{getCardDisplayName(locale, zone.cardId ?? zone.id.replace(/^card:/, ''))}
              {zone.ownerPlayerId && zone.ownerPlayerId !== displayPlayer.id ? <span className="farm-card-target-owner">{players.find(player => player.id === zone.ownerPlayerId)?.name ?? zone.displayOwnerName}</span> : null}
            </div>
            {renderPlayedCardReorg({ ...zone, zoneId: zone.id, isReorgDraft: true })}
          </div>
        ))}
      </section>
    ) : null}
    </div>
    <div className="played-cards">
      <h3>{t(locale, 'ui.playedCards')}</h3>
      {parentCardDisplays.length > 0 ? (
        <div className="parent-cards-row">
          {parentCardDisplays.map((card) => (
            <ParentCardTile
              key={card.id}
              locale={locale}
              id={card.id}
              infobox={card.infobox}
              completedTier={card.completedTier}
              devMode={devMode}
            />
          ))}
        </div>
      ) : null}
      <div className="played-row">
        {playedCardDisplays.map((card) => {
          const { rawId, cardType } = card
          const futureEntries = futureCardResources[rawId] ?? []
          const cardDisplay = cardDisplayMap.get(rawId)
          const cardDraftZones = nearbyAnimalZones.filter(zone => zone.cardId === rawId && zone.displaySource !== 'borrowed-played-card')

          return (
            <div key={card.cardId} className="played-card-slot" data-played-card-key={card.cardId}>
              <PlayedCardStats
                content={content}
                locale={locale}
                rawId={rawId}
                cardType={cardType}
                cardInfobox={cardInfoboxText(card, playerNames)}
                devMode={devMode}
                futureEntries={futureEntries}
                displayCounters={card.displayCounters}
                resourceStats={card.resourceStats}
                stack={card.stack}
                resourceGroups={card.resourceGroups}
                cardStacks={card.cardStacks}
                cardStackSelectionTiles={card.cardStackSelectionTiles}
                selectedPositionKeys={isInteractive ? pendingPositionSelections : undefined}
                togglePositionSelection={isInteractive ? togglePositionSelection : undefined}
                heldWorkerId={card.heldWorkerId}
                pledgedBy={card.pledgedBy}
                playerColor={displayPlayer.color}
                inlineStats={inlineCardStats}
              />
              {(card.animalMarkers ?? []).filter((marker) => marker.count > 0).map((marker, index) => (
                <div key={index} className="played-card-readonly-animals" data-animal-pose={marker.pose}
                  aria-label={`${marker.animal}: ${marker.count}`}>
                  <span className={`res-icon res-icon-${marker.animal}`} aria-hidden="true" />
                  <span>{marker.count}</span>
                </div>
              ))}
              {cardDraftZones.length > 0 ? cardDraftZones.map(zone => (
                <div key={zone.id} data-card-animal-draft-zone={zone.id}>
                  {renderPlayedCardReorg({ ...zone, zoneId: zone.id, isReorgDraft: true })}
                </div>
              )) : cardDisplay
                ? cardDisplay.isReorgDraft
                  ? renderPlayedCardReorg(cardDisplay)
                  : (
                      <div className="played-card-readonly-animals">
                        <AnimalCount
                          count={cardDisplay.animalCount}
                          animalType={cardDisplay.animalType}
                          animalCounts={cardDisplay.animalCounts}
                          capacity={cardDisplay.capacity}
                        />
                      </div>
                    )
                : null}
            </div>
          )
        })}
      </div>
      {borrowedPlayedCardDisplays.length > 0 ? (
        <div className="played-cards-by-others">
          <div className="played-cards-by-others-title">{t(locale, 'ui.playedCardsByOthers')}</div>
          <div className="played-row played-row-by-others">
            {borrowedPlayedCardDisplays.map((display) => {
              const owner = players.find((player) => player.id === display.ownerPlayerId)
              const ownerName = owner
                ? getPlayerDisplayName(locale, owner.name, players.indexOf(owner), owner.nameIsDefault)
                : display.displayOwnerName
              return (
                <div
                  key={display.zoneId}
                  className="played-card-slot borrowed-played-card-slot"
                  data-testid={`borrowed-played-card-${display.zoneId}`}
                >
                  <PlayerCard
                    locale={locale}
                    cardId={display.cardId}
                    cardType={display.cardType}
                    devMode={devMode}
                    disabled
                  />
                  {ownerName ? (
                    <div className="borrowed-played-card-owner">{ownerName}</div>
                  ) : null}
                  {display.isReorgDraft
                    ? renderPlayedCardReorg(display)
                    : (
                        <div className="played-card-readonly-animals">
                          <AnimalCount
                            count={display.animalCount}
                            animalType={display.animalType}
                            animalCounts={display.animalCounts}
                            capacity={display.capacity}
                          />
                        </div>
                      )}
                </div>
              )
            })}
          </div>
        </div>
      ) : null}
    </div>
    {showHand ? (handOutlet ? createPortal(handPanel, handOutlet) : handPanel) : null}
  </section>
  )
}
