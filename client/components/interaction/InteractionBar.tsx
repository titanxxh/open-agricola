import { renderResourceAwareText, renderEffectPreview, renderDescriptionPreview, hasPositiveResources, renderPaymentSourceCards } from './ActionDescription'
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { Locale } from '../../../shared/i18n'
import { t } from '../../../shared/i18n'
import type { AnimalKey } from '../../../shared/contract/animals'
import { ResourceLine } from '../common/ResourceLine'
import { formatAnimalCounts } from '../../utils/format'
import type {
  ActionChoiceOption,
  ChoiceMultiSelect,
  PaymentResourceMap,
  Resource,
} from '../../../shared/contract/types'
import { AnytimeBar } from './AnytimeBar'
import { getCardDisplayName, translateCardText } from '../common/cardText'
import { getGuestDispatchLabel } from '../common/guestText'
import { getParentFatherOptionText } from '../common/parentCardText'
import { ResourceQuantitySelectPanel } from './ResourceQuantitySelectPanel'
import { ResourceBatchExchangePanel } from './ResourceBatchExchangePanel'
import type {
  InteractionBarActions,
  InteractionBarModel,
  InteractionBarText,
} from '../../app/interaction-bar-presentation'
import type { FenceSelectionQuoteState } from '../../app/fence-selection-quote'

type ResourceExchangeLabelParams = {
  resourcesPaid?: PaymentResourceMap
  resourcesGained?: Partial<Resource>
  bonusVp?: number
}

const emptyAnimalCounts: Record<AnimalKey, number> = { sheep: 0, boar: 0, cattle: 0, horse: 0 }
const animalCountOrder: AnimalKey[] = ['sheep', 'boar', 'cattle', 'horse']

const renderInteractionText = (locale: Locale, text: InteractionBarText): string => {
  if (text.text !== undefined) return text.text
  return text.key ? translateCardText(locale, text.key, text.params) : ''
}

const AnimalCountLine = ({
  locale,
  counts,
}: {
  locale: Locale
  counts: Partial<Record<AnimalKey, number>>
}) => (
  <span className="interaction-animal-counts">
    {animalCountOrder
      .filter((animal) => animal !== 'horse' || counts.horse !== undefined)
      .map((animal) => {
        const count = counts[animal] ?? 0
        const label = `${t(locale, `resources.${animal}`)}: ${count}`
        return (
          <span key={animal} className="interaction-animal-count" title={label} aria-label={label}>
            <span className={`res-icon res-icon-${animal}`} aria-hidden="true" />
            <span className="interaction-animal-count-value">{count}</span>
          </span>
        )
      })}
  </span>
)

const isResourceExchangeLabelParams = (
  value: unknown,
): value is ResourceExchangeLabelParams =>
  !!value && typeof value === 'object'

const getEffectPreviewSubtitle = (
  locale: Locale,
  option: ActionChoiceOption,
): ReactNode => {
  switch (option.effectPreview?.kind) {
    case 'payment':
      return translateCardText(locale, 'actions.pay.name')
    case 'resourceExchange':
      return translateCardText(locale, 'ui.interactionResourceExchange')
    default:
      return null
  }
}

const renderOptionLabel = (
  locale: Locale,
  option: ActionChoiceOption,
): ReactNode => {
  const parentLabel = getParentFatherOptionText(locale, option)
  if (parentLabel) return renderResourceAwareText(parentLabel)
  if (
    option.labelKey === 'prompt.selectPaymentOption' &&
    option.labelParams &&
    typeof option.labelParams === 'object' &&
    'resourcesPaid' in option.labelParams
  ) {
    return (
      <span className="payment-option-content">
        {Object.keys(option.labelParams.resourcesPaid as PaymentResourceMap).filter(k => (option.labelParams?.resourcesPaid as Record<string, number>)[k] > 0).length === 0 ? (
          <span>{t(locale, 'ui.interactionPaymentFree')}</span>
        ) : (
          <ResourceLine locale={locale} mode="payment" resources={option.labelParams.resourcesPaid as PaymentResourceMap} hideZero />
        )}
        {!!option.labelParams.cardUsed && (
          <span className="payment-option-card">
            {' '}
            ({t(locale, 'ui.interactionPaymentReturn')} {getCardDisplayName(locale, option.labelParams.cardUsed as string)})
          </span>
        )}
        {renderPaymentSourceCards(
          locale,
          Array.isArray(option.labelParams.sourceCards)
            ? (option.labelParams.sourceCards as string[])
            : undefined,
        )}
      </span>
    )
  }
  if (
    option.labelKey === 'ui.interactionResourceExchange' &&
    isResourceExchangeLabelParams(option.labelParams)
  ) {
    return (
      <span className="interaction-resource-exchange">
        {hasPositiveResources(option.labelParams.resourcesPaid) ? (
          <ResourceLine
            locale={locale}
            mode="payment"
            resources={option.labelParams.resourcesPaid ?? {}}
            hideZero
          />
        ) : (
          <span>{t(locale, 'ui.interactionPaymentFree')}</span>
        )}
        <span className="interaction-resource-exchange-arrow" aria-hidden="true">
          <span className="res-icon res-icon-arrow" />
        </span>
        <ResourceLine
          locale={locale}
          resources={option.labelParams.resourcesGained ?? {}}
          bonusVp={option.labelParams.bonusVp ?? 0}
          hideZero
        />
      </span>
    )
  }
  if (
    option.labelKey === 'ui.interactionActionOrReplace' &&
    option.labelParams &&
    typeof option.labelParams.actionNameKey === 'string'
  ) {
    return t(locale, option.labelKey, {
      action: t(locale, option.labelParams.actionNameKey),
    })
  }
  if (
    option.labelKey === 'ui.interactionUseCard' &&
    option.labelParams &&
    typeof option.labelParams.cardNameKey === 'string'
  ) {
    return t(locale, option.labelKey, {
      card: translateCardText(locale, option.labelParams.cardNameKey),
    })
  }
  const label = translateCardText(
    locale,
    option.labelKey,
    option.labelParams as Record<string, string | number> | undefined,
  )
  return renderResourceAwareText(label)
}

const renderOptionContent = (
  locale: Locale,
  option: ActionChoiceOption,
): ReactNode => {
  const guest = getGuestDispatchLabel(locale, option)
  if (guest) return guest
  const description = option.descriptionPreview ?? (option.effectPreview?.kind === 'rule' ? option.effectPreview.description : undefined)
  const identityInDescription = description && description.kind !== 'conditional' && description.labelKey === option.labelKey
    && (description.kind !== 'action' || description.showLabel !== false)
  const identity = option.labelRole === 'identity' && !identityInDescription ? renderOptionLabel(locale, option) : null
  if (option.descriptionPreview) {
    return (
      <span className="interaction-option-stack">
        {identity ? <span className="interaction-option-title">{identity}</span> : null}
        <span className="interaction-option-main">
          {renderDescriptionPreview(locale, option.descriptionPreview, getParentFatherOptionText(locale, option))}
        </span>
      </span>
    )
  }
  if (!option.effectPreview) {
    return <span>{renderOptionLabel(locale, option)}{option.targetCard ? <span className="interaction-option-subtitle" data-target-card={option.targetCard.cardId}>
      {t(locale, 'ui.choiceActionCard')}: {option.targetCard.actionNameKeys.map((key) => t(locale, key)).join(' / ')}
    </span> : null}</span>
  }
  const subtitle = identity ? null : getEffectPreviewSubtitle(locale, option)
  return (
    <span className="interaction-option-stack">
      {identity ? <span className="interaction-option-title">{identity}</span> : null}
      <span className="interaction-option-main">
        {renderEffectPreview(locale, option.effectPreview)}
      </span>
      {subtitle ? (
        <span className="interaction-option-subtitle">{subtitle}</span>
      ) : null}
    </span>
  )
}

const isSkipChoiceOption = (option: ActionChoiceOption) =>
  option.value === '__skip__' || option.labelKey === 'ui.interactionOptionalSkip'

const renderChoiceOptionContent = ({
  locale,
  option,
  isOptionalActionPrompt,
  optionalActionName,
  triggerCardName,
}: {
  locale: Locale
  option: ActionChoiceOption
  isOptionalActionPrompt: boolean
  optionalActionName: string | null
  triggerCardName: string | null
}): ReactNode => {
  if (isOptionalActionPrompt && isSkipChoiceOption(option)) {
    if (triggerCardName) {
      return t(locale, 'ui.interactionOptionalSkipCard', { card: triggerCardName })
    }
    if (optionalActionName) {
      return t(locale, 'ui.interactionOptionalSkipAction', { action: optionalActionName })
    }
  }
  return renderOptionContent(locale, option)
}

function ChoiceSingleSelectPanel({ locale, options, defaultValue, confirmLabelKey, resolveChoice, isInteractive }: {
  locale: Locale; options: ActionChoiceOption[]; defaultValue?: string; confirmLabelKey: string
  resolveChoice: (value: string) => void; isInteractive: boolean
}) {
  const [selected, setSelected] = useState(defaultValue ?? '')
  return <div className="interaction-actions">
    <div role="radiogroup">
      {options.map(option => <button key={option.value} type="button" role="radio"
        aria-checked={selected === option.value} disabled={!isInteractive || option.disabled}
        data-choice-value={option.value} onClick={() => setSelected(option.value)}>
        {getGuestDispatchLabel(locale, option) ?? renderOptionLabel(locale, option)}
      </button>)}
    </div>
    <button type="button" disabled={!isInteractive || !options.some(option => option.value === selected && !option.disabled)}
      onClick={() => resolveChoice(selected)}>{translateCardText(locale, confirmLabelKey)}</button>
  </div>
}

function ChoiceMultiSelectPanel({ locale, options, selection, resolveChoice, isInteractive }: {
  locale: Locale
  options: ActionChoiceOption[]
  selection: ChoiceMultiSelect
  resolveChoice: (value: string) => void
  isInteractive: boolean
}) {
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const { valuePrefix, minSelections, maxSelections } = selection
  const toggle = (option: ActionChoiceOption) => {
    if (!isInteractive || option.disabled) return
    setSelected((previous) => {
      const next = new Set(previous)
      if (next.has(option.value)) next.delete(option.value)
      else if (next.size < maxSelections) next.add(option.value)
      return next
    })
  }
  const confirm = () => resolveChoice(valuePrefix + options
    .filter((option) => selected.has(option.value))
    .map((option) => option.value).join(','))

  return (
    <div className="choice-multi-select">
      <div className="interaction-subtitle" aria-live="polite">
        {t(locale, 'ui.interactionSelectionSubtitle', { selected: selected.size, max: maxSelections })}
      </div>
      <div className="choice-multi-select-grid">
        {options.map((option) => {
          const checked = selected.has(option.value)
          return (
            <label key={option.value} className={`choice-multi-select-tile${checked ? ' selected' : ''}`}>
              <input
                type="checkbox"
                checked={checked}
                disabled={!isInteractive || !!option.disabled || (!checked && selected.size >= maxSelections)}
                onChange={() => toggle(option)}
              />
              {renderOptionContent(locale, option)}
            </label>
          )
        })}
      </div>
      <div className="interaction-actions">
        <button onClick={confirm} disabled={!isInteractive || selected.size < minSelections}>
          {t(locale, 'ui.interactionConfirmButton')} ({selected.size}/{maxSelections})
        </button>
        {minSelections === 0 ? (
          <button onClick={() => resolveChoice(valuePrefix)} disabled={!isInteractive}>
            {t(locale, 'ui.interactionOptionalSkip')}
          </button>
        ) : null}
      </div>
    </div>
  )
}

function CollectorMultiSelect({ locale, options, needed, resolveChoice, isInteractive }: {
  locale: Locale
  options: ActionChoiceOption[]
  needed: number
  resolveChoice: (value: string) => void
  isInteractive: boolean
}) {
  const [selected, setSelected] = useState<Set<string>>(new Set())

  const toggle = (value: string) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(value)) {
        next.delete(value)
      } else if (next.size < needed) {
        next.add(value)
      }
      return next
    })
  }

  return (
    <div className="collector-multi-select">
      <div className="interaction-subtitle">
        {t(locale, 'ui.interactionCollectorCount', { selected: selected.size, needed })}
      </div>
      <div className="collector-options">
        {options.map((option) => {
          const content = renderOptionContent(locale, option)
          const showValueIcon = typeof content === 'string'
          return (
            <label key={option.value} className={`collector-option ${selected.has(option.value) ? 'selected' : ''}`}>
              <input
                type="checkbox"
                checked={selected.has(option.value)}
                onChange={() => toggle(option.value)}
                disabled={!isInteractive || (!selected.has(option.value) && selected.size >= needed)}
              />
              {showValueIcon ? <span className={`res-icon res-icon-${option.value}`} /> : null}
              {content}
            </label>
          )
        })}
      </div>
      <button
        className="collector-confirm"
        onClick={() => resolveChoice([...selected].join(','))}
        disabled={!isInteractive || selected.size !== needed}
      >
        {t(locale, 'ui.interactionConfirmButton')} ({selected.size}/{needed})
      </button>
    </div>
  )
}

type Props = {
  model: InteractionBarModel
  actions: InteractionBarActions
  onReturnToTarget?: () => void
  prioritizeTask?: boolean
  fenceQuote?: FenceSelectionQuoteState
  rehearsalNotice?: ReactNode
  occupationHandAction?: {
    label: string
    testId: string
    disabled: boolean
    onClick: () => void
  }
  compactMobile?: boolean
}

export const InteractionBar = ({
  model,
  actions,
  onReturnToTarget,
  prioritizeTask = false,
  fenceQuote,
  rehearsalNotice,
  occupationHandAction,
  compactMobile = false,
}: Props) => {
  const barRef = useRef<HTMLDivElement>(null)
  const { locale, isInteractive } = model
  const body = model.body
  const choiceModel = model.choice
  const resourceQuantitySelect = model.pending.resourceQuantitySelect
  const resourceBatchExchangeSelect = model.pending.resourceBatchExchangeSelect
  const fencePlacementMode = model.farm.fence.placementMode
  const setFencePlacementMode = model.farm.fence.setPlacementMode
  const borrowedFenceSources = model.farm.fence.borrowedSources
  const animalReorg = model.animalReorg.state
  const reorgRemaining = model.animalReorg.remaining
  const hasReorgOverflow = model.animalReorg.hasOverflow
  const canUndoStep = model.controls.canUndoStep
  const canUndoAction = model.controls.canUndoAction
  const historyLength = model.controls.historyLength
  const hasActionStartSnapshot = model.controls.hasActionStartSnapshot
  const anytimeActions = model.controls.anytimeActions
  const {
    resolveChoice,
    confirmNextPlayer,
    confirmPlayerSwitch,
    confirmHarvestFeed,
    confirmHeating,
    undoStep: onUndo,
    undoAction: onUndoAction,
    showScoring: onShowScoring,
    takeAnytimeAction,
    confirmAnimalReorg,
    cancelAnimalDiscardPrompt,
    openReserveCooking,
  } = actions
  const convertToFood = openReserveCooking ? (
    <button type="button" onClick={openReserveCooking} disabled={!isInteractive}>
      {t(locale, 'ui.reorgConvertToFood')}
    </button>
  ) : null

  useLayoutEffect(() => {
    const bar = barRef.current
    const app = bar?.closest<HTMLElement>('.app')
    if (!bar || !app) return

    const updateHeight = () => {
      app.style.setProperty('--interaction-bar-height', `${bar.getBoundingClientRect().height}px`)
    }
    updateHeight()

    if (typeof ResizeObserver === 'undefined') {
      return () => app.style.removeProperty('--interaction-bar-height')
    }

    const observer = new ResizeObserver(updateHeight)
    observer.observe(bar)
    return () => {
      observer.disconnect()
      app.style.removeProperty('--interaction-bar-height')
    }
  }, [])

  const canTriggerUndoStep = isInteractive && historyLength > 0 && canUndoStep
  const canTriggerUndoAction = isInteractive && hasActionStartSnapshot && canUndoAction
  const suppressWaitingBody = compactMobile && body.kind === 'waiting'
  const hasVisibleBody = (body.kind !== 'none' && !suppressWaitingBody) || Boolean(rehearsalNotice) || Boolean(occupationHandAction)
  const hasCompactTopContent = !compactMobile || Boolean(onReturnToTarget) || canTriggerUndoStep || canTriggerUndoAction || anytimeActions.length > 0 || suppressWaitingBody
  const hideEmptyCompactTop = compactMobile && hasVisibleBody && !hasCompactTopContent

  return (
    <div ref={barRef} className={`interaction-bar${prioritizeTask ? ' interaction-bar--farm' : ''}${model.moorSolo ? ' interaction-bar--moor-solo' : ''}${compactMobile ? ' interaction-bar--compact' : ''}`} data-interaction-focus="controls">
      <div className={`interaction-bar__top${hideEmptyCompactTop ? ' interaction-bar__top--empty' : ''}`}>
        <div className="interaction-bar__controls">
          {onReturnToTarget ? <button type="button" onClick={onReturnToTarget}>
            {t(locale, 'ui.interactionReturnToTarget')}
          </button> : null}
          {!compactMobile || canTriggerUndoStep ? (
            <button onClick={onUndo} disabled={!canTriggerUndoStep}>
              {t(locale, 'ui.undoStep')}
            </button>
          ) : null}
          {!compactMobile || canTriggerUndoAction ? (
            <button onClick={onUndoAction} disabled={!canTriggerUndoAction}>
              {t(locale, 'ui.undoAction')}
            </button>
          ) : null}
          {!compactMobile ? (
            <button onClick={onShowScoring}>
              {t(locale, 'ui.scoringPadButton')}
            </button>
          ) : null}
          {suppressWaitingBody && !onReturnToTarget && !canTriggerUndoStep && !canTriggerUndoAction && body.title ? (
            <span className="interaction-bar__compact-status">{renderInteractionText(locale, body.title)}</span>
          ) : null}
        </div>
        <AnytimeBar
          anytimeActions={anytimeActions}
          locale={locale}
          isInteractive={isInteractive}
          takeAnytimeAction={takeAnytimeAction}
          variant="inline"
          compactMobile={compactMobile}
        />
      </div>
      {hasVisibleBody ? (
        <div className="interaction-bar__body">
          {rehearsalNotice}
          {body.kind === 'animalReorg' ? (
            <>
              <div className="interaction-title">
                {body.title ? renderInteractionText(locale, body.title) : null}
              </div>
              <div className="interaction-subtitle">
                {body.subtitle ? renderInteractionText(locale, body.subtitle) : null}
              </div>
              <div className="interaction-reorg-panel">
                <div className="interaction-reorg-title">
                  {t(locale, 'ui.reorgPendingTitle')}
                </div>
                <div className="interaction-reorg-row">
                  <span>{t(locale, 'ui.reorgPending')}</span>
                  <AnimalCountLine locale={locale} counts={reorgRemaining ?? emptyAnimalCounts} />
                  {!animalReorg?.confirmDiscard && convertToFood ? (
                    <div className="interaction-actions">{convertToFood}</div>
                  ) : null}
                </div>
                {hasReorgOverflow ? (
                  <div className="interaction-error">{t(locale, 'ui.reorgOverAssign')}</div>
                ) : null}
                {animalReorg?.confirmDiscard ? (
                  <div className="interaction-reorg-warning">
                    <div>
                      {t(locale, 'ui.reorgDiscardPrompt', {
                        animals: formatAnimalCounts(
                          locale,
                          reorgRemaining ?? emptyAnimalCounts,
                        ),
                      })}
                    </div>
                    <div className="interaction-actions">
                      {convertToFood}
                      <button onClick={cancelAnimalDiscardPrompt} disabled={!isInteractive}>
                        {t(locale, 'ui.reorgAdjustMore')}
                      </button>
                      <button onClick={confirmAnimalReorg} disabled={!isInteractive || model.animalReorg.confirmDisabled}>
                        {t(locale, 'ui.reorgDiscardConfirm')}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="interaction-actions">
                    <button onClick={confirmAnimalReorg} disabled={!isInteractive || hasReorgOverflow || model.animalReorg.confirmDisabled}>
                      {t(locale, 'ui.reorgConfirm')}
                    </button>
                  </div>
                )}
              </div>
            </>
          ) : body.kind === 'resourceBatchExchangeSelect' && resourceBatchExchangeSelect ? (
            <ResourceBatchExchangePanel
              locale={locale}
              discardAvailableByResource={resourceBatchExchangeSelect.discardAvailableByResource}
              receiveResources={resourceBatchExchangeSelect.receiveResources}
              maxTotal={resourceBatchExchangeSelect.maxTotal}
              promptKey={resourceBatchExchangeSelect.promptKey}
              isConfirmDisabled={resourceBatchExchangeSelect.isConfirmDisabled}
              onConfirm={resourceBatchExchangeSelect.onConfirm}
              onCancel={resourceBatchExchangeSelect.onCancel}
            />
          ) : body.kind === 'resourceQuantitySelect' && resourceQuantitySelect ? (
            <ResourceQuantitySelectPanel
              locale={locale}
              availableByResource={resourceQuantitySelect.availableByResource}
              promptKey={resourceQuantitySelect.promptKey}
              requireAtLeastOne={resourceQuantitySelect.requireAtLeastOne}
              isConfirmDisabled={resourceQuantitySelect.isConfirmDisabled}
              onConfirm={resourceQuantitySelect.onConfirm}
              onCancel={resourceQuantitySelect.onCancel}
            />
          ) : body.kind === 'harvestFeed' || body.kind === 'heating' ? (
            <div className="interaction-confirm-inline">
              <div className="interaction-confirm-inline__text">
                <div className="interaction-title">
                  {body.title ? renderInteractionText(locale, body.title) : null}
                </div>
                <div className="interaction-subtitle">
                  {body.subtitle ? renderInteractionText(locale, body.subtitle) : null}
                </div>
              </div>
              <div className="interaction-actions">
                <button className="is-primary" onClick={() => body.kind === 'heating' ? confirmHeating() : confirmHarvestFeed()} disabled={!isInteractive || (body.kind === 'harvestFeed' && model.pending.harvestFeedConfirmDisabled)}>
                  {t(locale, 'ui.interactionConfirmButton')}
                </button>
              </div>
            </div>
          ) : body.kind === 'engineBlocked' ? (
            <div className="interaction-title">
              {body.title ? renderInteractionText(locale, body.title) : null}
            </div>
          ) : body.kind === 'choice' && choiceModel ? (
            <>
              <div className="interaction-title">
                {model.moorSolo
                  ? t(locale, model.moorSolo.window === 'preparation' ? 'solo.moorPreparation' : 'solo.moorRetention')
                  : renderInteractionText(locale, choiceModel.title)}
              </div>
              {model.moorSolo?.window === 'retention' ? (
                <div className="interaction-rule-hint">
                  {t(locale, 'solo.moorRetentionHint', { food: model.moorSolo.food })}
                </div>
              ) : null}
              {choiceModel.triggerSubtitle ? (
                <div className="interaction-subtitle">
                  {renderInteractionText(locale, choiceModel.triggerSubtitle)}
                </div>
              ) : null}
              {choiceModel.hint ? (
                <div className="interaction-rule-hint">
                  {renderInteractionText(locale, choiceModel.hint)}
                </div>
              ) : null}
              {choiceModel.subtitles.map((subtitle, index) => (
                <div
                  key={`${subtitle.key ?? subtitle.text ?? 'subtitle'}:${index}`}
                  className={`interaction-subtitle${subtitle.className ? ` ${subtitle.className}` : ''}`}
                >
                  {renderInteractionText(locale, subtitle)}
                </div>
              ))}
              {model.farm.selecting.fences && fenceQuote && fenceQuote.kind !== 'idle' ? (
                <div className="interaction-fence-cost" data-testid="fence-selection-cost" role="status">
                  {fenceQuote.kind === 'ready' ? t(locale, 'ui.fenceSelectionCost', { wood: fenceQuote.quote.woodCost })
                    : t(locale, fenceQuote.kind === 'pending' ? 'ui.fenceSelectionCostPending' : 'ui.fenceSelectionCostUnavailable')}
                </div>
              ) : null}
              {choiceModel.borrowedFenceControlsVisible && borrowedFenceSources ? (
                <div className="borrowed-fence-source-controls">
                  <div className="borrowed-fence-source-title">
                    {t(locale, 'ui.borrowedFenceSourceTitle')}
                  </div>
                  <div className="borrowed-fence-source-options">
                    {borrowedFenceSources.donors.map((donor) => {
                      const isSelected =
                        borrowedFenceSources.selectedPlayerId === donor.playerId
                      const isAtCap = donor.allocated >= donor.cap
                      return (
                        <button
                          key={donor.playerId}
                          type="button"
                          className={`borrowed-fence-source-option${isSelected ? ' active' : ''}`}
                          data-player-color={donor.color}
                          aria-pressed={isSelected}
                          disabled={!isInteractive || (!isSelected && isAtCap)}
                          onClick={() => borrowedFenceSources.onSelect(donor.playerId)}
                        >
                          <span className="borrowed-fence-source-dot" />
                          <span className="borrowed-fence-source-name">{donor.name}</span>
                          <span className="borrowed-fence-source-count">
                            {t(locale, 'ui.borrowedFenceSourceCount', {
                              allocated: donor.allocated,
                              cap: donor.cap,
                            })}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              ) : null}
              {choiceModel.fenceModeToggleVisible && setFencePlacementMode ? (
                <div
                  className="fence-mode-toggle"
                  role="radiogroup"
                  aria-label={t(locale, 'ui.fenceModeToggle')}
                >
                  <button
                    type="button"
                    role="radio"
                    aria-checked={fencePlacementMode === 'fence'}
                    className={fencePlacementMode === 'fence' ? 'active' : ''}
                    onClick={() => setFencePlacementMode('fence')}
                  >
                    {t(locale, 'ui.fenceModeFence')}
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={fencePlacementMode === 'palisade'}
                    className={fencePlacementMode === 'palisade' ? 'active' : ''}
                    onClick={() => setFencePlacementMode('palisade')}
                  >
                    {t(locale, 'ui.fenceModePalisade')}
                  </button>
                </div>
              ) : null}
              {choiceModel.errors.map((error, index) => (
                <div key={`${error.key ?? error.text ?? 'error'}:${index}`} className="interaction-error">
                  {renderInteractionText(locale, error)}
                </div>
              ))}
              {!choiceModel.showOptions ? null : choiceModel.confirmLabelKey ? (
                <ChoiceSingleSelectPanel
                  key={`${choiceModel.confirmLabelKey}:${model.pending.choice?.playerIndex}:${model.pending.choice?.spaceId}:${choiceModel.visibleOptions.map(({ option }) => option.value).join('|')}`}
                  locale={locale} options={choiceModel.visibleOptions.map(entry => entry.option)}
                  defaultValue={choiceModel.defaultValue} confirmLabelKey={choiceModel.confirmLabelKey}
                  resolveChoice={resolveChoice} isInteractive={isInteractive}
                />
              ) : choiceModel.multiSelect ? (
                <ChoiceMultiSelectPanel
                  key={`${choiceModel.multiSelect.valuePrefix}:${model.pending.choice?.playerIndex}:${model.pending.choice?.spaceId}:${choiceModel.multiSelect.minSelections}:${choiceModel.multiSelect.maxSelections}:${choiceModel.visibleOptions.map(({ option }) => `${option.value}:${!!option.disabled}`).join('|')}`}
                  locale={locale}
                  options={choiceModel.visibleOptions.map((entry) => entry.option)}
                  selection={choiceModel.multiSelect}
                  resolveChoice={resolveChoice}
                  isInteractive={isInteractive}
                />
              ) : choiceModel.useCollector ? (
                <CollectorMultiSelect
                  locale={locale}
                  options={choiceModel.visibleOptions.map((entry) => entry.option)}
                  needed={choiceModel.collectorNeeded}
                  resolveChoice={resolveChoice}
                  isInteractive={isInteractive}
                />
              ) : (
                <div className="interaction-actions">
                  {choiceModel.visibleOptions.map(({ option, disabled, disabledTitleKey, sourceCardName }) => {
                    return (
                      <button
                        key={option.value}
                        data-choice-value={option.value}
                        disabled={disabled}
                        title={disabledTitleKey ? t(locale, disabledTitleKey) : undefined}
                        className={option.disabled ? 'choice-option-disabled' : undefined}
                        onClick={() => {
                          if (option.disabled) return
                          resolveChoice(option.value)
                        }}
                      >
                        {model.moorSolo && option.effectPreview?.kind === 'payment'
                          ? <span>{translateCardText(locale, option.labelKey)} </span>
                          : null}
                        {sourceCardName ? <span className="interaction-option-source">{sourceCardName}{': '}</span> : null}
                        {renderChoiceOptionContent({
                          locale,
                          option,
                          isOptionalActionPrompt: choiceModel.isOptionalActionPrompt,
                          optionalActionName: choiceModel.optionalActionName,
                          triggerCardName: choiceModel.triggerCardName,
                        })}
                      </button>
                    )
                  })}
                </div>
              )}
            </>
          ) : body.kind === 'playerSwitch' ? (
            <div className="interaction-confirm-inline">
              <div className="interaction-confirm-inline__text">
                <div className="interaction-title">
                  {body.title ? renderInteractionText(locale, body.title) : null}
                </div>
              </div>
              <div className="interaction-actions">
                <button className="is-primary" onClick={confirmPlayerSwitch} disabled={!isInteractive || model.pending.playerSwitchConfirmDisabled}>
                  {t(locale, 'ui.interactionPlayerSwitchConfirm')}
                </button>
              </div>
            </div>
          ) : body.kind === 'nextPlayer' ? (
            <div className="interaction-confirm-inline">
              <div className="interaction-confirm-inline__text">
                <div className="interaction-title">
                  {body.title ? renderInteractionText(locale, body.title) : null}
                </div>
              </div>
              <div className="interaction-actions">
                <button className="is-primary" onClick={confirmNextPlayer} disabled={!isInteractive || model.pending.nextPlayerConfirmDisabled}>
                  {t(locale, model.playerNames.length === 1 ? 'solo.continue' : 'ui.interactionConfirmSwitch')}
                </button>
              </div>
            </div>
          ) : (
            <div className="interaction-title">
              {body.title ? renderInteractionText(locale, body.title) : null}
            </div>
          )}
          {occupationHandAction ? (
            <div className="interaction-actions">
              <button type="button" className="is-primary" data-testid={occupationHandAction.testId}
                disabled={occupationHandAction.disabled} onClick={occupationHandAction.onClick}>
                {occupationHandAction.label}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
