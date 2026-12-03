import { t as translateMessage } from '../../../shared/i18n'
import { Fragment, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { Locale } from '../../../shared/i18n'
import { formatMessage, t } from '../../../shared/i18n'
import type { GameState, PaymentResourceMap, PlayerState, Resource } from '../../../shared/contract/types'
import type { ActionDetailParts } from '../../../shared/contract/protocol/game'
import type { SeasonalAdjustment } from '../../../shared/contract/seasonal-adjustments'
import { PlayerCard } from '../common/PlayerCard'
import { ResourceLine } from '../common/ResourceLine'
import { ResourceText } from '../common/ResourceText'
import { getCardDisplayText, translateCardText } from '../common/cardText'
import { getCardMeta } from '../../services/card-meta'
import { logPlayerRefs, resolveLogPlayerNames } from '../../../shared/events/log-player-names'
import { readCardInfoboxParts } from '../../../shared/projections/card-infobox'
import { resolveCardDisplayName, resolveCardRef, type CardRef } from './card-reference'
import { cardActionSourceCardId } from '../../../shared/projections/card-action-id'

const joinCardNames = (locale: Locale, names: string[]) =>
  names.join(translateMessage(locale, 'ui.listSeparator'))

const resolveMaybeTranslationKey = (locale: Locale, value: string): string => {
  const translated = translateCardText(locale, value)
  if (translated !== value) return translated
  const actionKey = `actions.${value}.name`
  const actionName = t(locale, actionKey)
  if (actionName !== actionKey) return actionName
  // An unnamed card action, including one already recorded in a retained log, reads as its card's effect.
  const cardId = cardActionSourceCardId(value)
  return cardId ? t(locale, 'log.cardEffectAction', { card: resolveCardDisplayName(locale, cardId) }) : value
}

const houseTypeLabel = (locale: Locale, type: PlayerState['houseType']) => {
  if (type === 'clay') return t(locale, 'ui.houseClay')
  if (type === 'stone') return t(locale, 'ui.houseStone')
  return t(locale, 'ui.houseWood')
}

const workerDestinationLabel = (locale: Locale, destination: string): string => {
  if (destination === 'home') return t(locale, 'log.workerDestinationHome')
  if (destination === 'reserve') return t(locale, 'log.workerDestinationReserve')
  if (destination === 'supply') return t(locale, 'log.workerDestinationSupply')
  return destination
}

const parentMotherRewardLabel = (locale: Locale, reward: string): string => {
  if (reward === 'field') return t(locale, 'log.parentMotherRewardField')
  if (reward === 'stable') return t(locale, 'log.parentMotherRewardStable')
  const resourceLabel = t(locale, `resources.${reward}`)
  return resourceLabel === `resources.${reward}` ? reward : resourceLabel
}

const resolveAccumulationTarget = (
  locale: Locale,
  params: Record<string, unknown>,
  playerName: ReactNode,
): ReactNode => {
  if (params.target === 'actionSpace') return String(params.action ?? '')
  if (params.target === 'card') {
    const cardId = typeof params.cardId === 'string' ? params.cardId : ''
    const cardName = cardId ? resolveCardDisplayName(locale, cardId) : ''
    const player = typeof params.player === 'string' ? params.player : ''
    return player ? renderRichTemplate(locale, 'ui.cardOwner', { cardName }, { player: playerName ?? player }) : cardName
  }
  if (params.target === 'roundCard') {
    const round = Number(params.round)
    if (!Number.isInteger(round) || round < 1 || round > 14) {
      return translateMessage(locale, "ui.copy.components_board_log_rendering.round_card_1af5ae")
    }
    return translateMessage(locale, "ui.copy.components_board_log_rendering.round_card_229f44", { value0: round })
  }
  return String(params.target ?? '')
}

const resolveCardDesc = (locale: Locale, ref: CardRef): string => {
  const meta = getCardMeta(ref.id)
  return meta ? getCardDisplayText(locale, ref.id, meta).description : ''
}

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const joinCardRefs = (locale: Locale, refs: CardRef[]) => (
  <>
    {refs.map((ref, index) => (
      <Fragment key={ref.id}>
        {index > 0 ? (translateMessage(locale, "ui.copy.components_board_log_rendering.separator_9dcfea")) : null}
        <LogCardLink locale={locale} cardRef={ref}>
          {ref.name}
        </LogCardLink>
      </Fragment>
    ))}
  </>
)

type TooltipPosition = { top: number; left: number }

const renderRichTemplate = (
  locale: Locale,
  key: string,
  textParams: Record<string, string | number>,
  richParams: Record<string, ReactNode>,
): ReactNode[] => {
  const keys = Object.keys(richParams)
  if (!keys.length) return [translateCardText(locale, key, textParams)]
  // Split only the locale's rich placeholders, before any player-supplied text is inserted.
  const placeholders = new RegExp(`\\{(${keys.map(escapeRegExp).join('|')})\\}`, 'g')
  return translateCardText(locale, key).split(placeholders).map((part, index) =>
    index % 2 ? <Fragment key={index}>{richParams[part]}</Fragment> : formatMessage(undefined, part, textParams),
  ).filter(part => part !== '')
}

function LogPlayerName({ name, color }: { name: string; color?: PlayerState['color'] }) {
  return color ? <span className="action-log__player-name" data-player-color={color}>{name}</span> : name
}

const renderSeasonalCostAdjustments = (
  locale: Locale,
  adjustments: SeasonalAdjustment[] | undefined,
): ReactNode[] => (adjustments ?? []).flatMap(({ season, resources }) => {
  const reductions: Partial<Resource> = {}
  const increases: Partial<Resource> = {}
  for (const [key, amount] of Object.entries(resources)) {
    if (amount < 0) reductions[key as keyof Resource] = -amount
    if (amount > 0) increases[key as keyof Resource] = amount
  }
  return [
    { key: 'log.seasonalCostReduction', resources: reductions },
    { key: 'log.seasonalCostIncrease', resources: increases },
  ].filter(adjustment => Object.keys(adjustment.resources).length > 0)
    .map(adjustment => (
      <Fragment key={`${season}-${adjustment.key}`}>
        {renderRichTemplate(locale, adjustment.key, { season: t(locale, `ui.seasons.${season}`) }, {
          resources: <ResourceLine locale={locale} resources={adjustment.resources} />,
        })}
      </Fragment>
    ))
})

export const LogCardLink = ({
  locale,
  cardRef,
  children,
}: {
  locale: Locale
  cardRef: CardRef
  children: string
}) => {
  const [open, setOpen] = useState(false)
  const [tooltipPosition, setTooltipPosition] = useState<TooltipPosition | null>(null)
  const triggerRef = useRef<HTMLSpanElement | null>(null)
  const tooltipRef = useRef<HTMLSpanElement | null>(null)

  useLayoutEffect(() => {
    if (!open) return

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
  }, [open])

  return (
    <span
      ref={triggerRef}
      className="log-card-link"
      tabIndex={0}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
    >
      {children}
      {open && (
        <span
          ref={tooltipRef}
          className="log-card-tooltip"
          role="tooltip"
          style={{
            top: tooltipPosition?.top ?? -9999,
            left: tooltipPosition?.left ?? -9999,
          }}
        >
          <span className="log-card-tooltip-preview">
            <PlayerCard
              locale={locale}
              cardId={cardRef.id}
              cardType={cardRef.type}
              className="log-card-preview"
            />
          </span>
          <span className="log-card-tooltip-meta">
            <strong>{cardRef.name}</strong>
            <ResourceText className="log-card-tooltip-desc" text={resolveCardDesc(locale, cardRef)} />
          </span>
        </span>
      )}
    </span>
  )
}

/**
 * Renders pre-prepared log parts inline (no wrapping element). Plain-text
 * fragments embedded in `parts` are scanned for known card names and wrapped
 * in `<LogCardLink>` for hover preview.
 */
export const LogParts = ({
  parts,
  cardRefs,
  locale,
}: {
  parts: ReactNode[]
  cardRefs: CardRef[]
  locale: Locale
}) => {
  const refsByName = new Map<string, CardRef>()
  cardRefs.forEach((ref) => {
    if (!refsByName.has(ref.name)) refsByName.set(ref.name, ref)
  })

  const pattern = Array.from(refsByName.keys())
    .sort((a, b) => b.length - a.length)
    .map((name) => escapeRegExp(name))
    .join('|')

  return (
    <>
      {parts.map((part, index) => {
        if (typeof part !== 'string') {
          return <Fragment key={`node-${index}`}>{part}</Fragment>
        }
        if (!pattern) {
          return <Fragment key={`text-${index}`}>{part}</Fragment>
        }
        const textParts = part.split(new RegExp(`(${pattern})`, 'g')).filter(Boolean)
        return (
          <Fragment key={`text-${index}`}>
            {textParts.map((textPart, textIndex) => {
              const ref = refsByName.get(textPart)
              if (!ref) return <Fragment key={`plain-${index}-${textIndex}`}>{textPart}</Fragment>
              return (
                <LogCardLink key={`${ref.id}-${index}-${textIndex}`} locale={locale} cardRef={ref}>
                  {textPart}
                </LogCardLink>
              )
            })}
          </Fragment>
        )
      })}
    </>
  )
}

export type PreparedLogEntry = {
  parts: ReactNode[]
  cardRefs: CardRef[]
  /** Plain-text version (no rich substitutions) for icon classification etc. */
  plainText: string
}

const stringifyParams = (
  params: Record<string, unknown> | undefined,
): Record<string, string | number> => {
  if (!params) return {}
  const out: Record<string, string | number> = {}
  for (const [k, v] of Object.entries(params)) {
    if (typeof v === 'string' || typeof v === 'number') out[k] = v
    else if (v != null) out[k] = String(v)
  }
  return out
}

const collectReferencedCardIds = (params: Record<string, unknown> | undefined): string[] => {
  if (!params) return []

  const cardIds: string[] = []
  if (typeof params.cardId === 'string') cardIds.push(params.cardId)
  if (typeof params.fromCardId === 'string') cardIds.push(params.fromCardId)
  if (typeof params.toCardId === 'string') cardIds.push(params.toCardId)
  if (typeof params.sourceCardId === 'string') cardIds.push(params.sourceCardId)
  if (typeof params.sourceCard === 'string') cardIds.push(params.sourceCard)
  if (params.improvements) {
    const ids = Array.isArray(params.improvements)
      ? params.improvements
      : String(params.improvements).split(',')
    ids.forEach((id) => {
      if (typeof id === 'string') cardIds.push(id.trim())
    })
  }
  if (params.occupations) {
    const ids = Array.isArray(params.occupations)
      ? params.occupations
      : String(params.occupations).split(',')
    ids.forEach((id) => {
      if (typeof id === 'string') cardIds.push(id.trim())
    })
  }
  if (params.returnedCards) {
    const ids = Array.isArray(params.returnedCards)
      ? params.returnedCards
      : String(params.returnedCards).split(',')
    ids.forEach((id) => {
      if (typeof id === 'string') cardIds.push(id.trim())
    })
  }
  if (Array.isArray(params.bonusSources)) {
    params.bonusSources.forEach((id) => {
      if (typeof id === 'string') cardIds.push(id.trim())
    })
  }
  const detailParts = params.detailParts as ActionDetailParts | undefined
  detailParts?.effects?.improvements?.forEach((id) => cardIds.push(id))
  detailParts?.effects?.minorImprovements?.forEach((id) => cardIds.push(id))
  detailParts?.bonusSources?.forEach((id) => cardIds.push(id))
  return cardIds
}

const richResourceParamKeys = ['resources', 'animals', 'crops', 'goods', 'tax'] as const
const cardDisplayParamKeys = ['cardId', 'fromCardId', 'toCardId', 'sourceCardId'] as const

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)

const accumulationSeasonDetails = (locale: Locale, params: Record<string, unknown>): ReactNode[] => {
  if (!Array.isArray(params.seasonalAdjustments)) return []
  return params.seasonalAdjustments.flatMap((adjustment, index) => {
    if (!isRecord(adjustment) || !isRecord(adjustment.resources) || typeof adjustment.season !== 'string') return []
    const changes = Object.entries(adjustment.resources).flatMap(([resource, amount]) => {
      if (typeof amount !== 'number' || amount === 0) return []
      return [<Fragment key={resource}>
        {amount > 0 ? '+' : '−'}<ResourceLine locale={locale} resources={{ [resource]: Math.abs(amount) }} />
      </Fragment>]
    })
    if (changes.length === 0) return []
    return [<Fragment key={`season-${index}`}>
      {index > 0 ? (translateMessage(locale, "ui.copy.components_board_log_rendering.separator_ea2772")) : null}
      {t(locale, `ui.seasons.${adjustment.season}`)} {changes}
    </Fragment>]
  })
}

export const prepareLogEntry = (
  entry: GameState['log'][number],
  locale: Locale,
  playerNames: Readonly<Record<string, string>>,
  playerColors: ReadonlyMap<string, PlayerState['color']>,
): PreparedLogEntry => {
  const cardIds = collectReferencedCardIds(entry.params)
  const params = resolveLogPlayerNames(entry, playerNames).params
  let templateKey = entry.key
  if (typeof params?.cardId === 'string') {
    if (entry.key === 'log.placeFarmer' && typeof params.placementOrdinal === 'number') {
      templateKey = 'log.cardPersonPlaced'
    } else if (entry.key === 'log.actionDetail' && typeof params.fromSpace === 'string') {
      templateKey = 'log.workerMovedToCard'
      params.fromSpace = resolveMaybeTranslationKey(locale, params.fromSpace)
    }
  }
  const richParams: Record<string, ReactNode> = {}
  for (const [param, id] of Object.entries(logPlayerRefs(entry))) {
    const name = params?.[param]
    if (typeof name === 'string') {
      richParams[param] = <LogPlayerName name={name} color={id ? playerColors.get(id) : undefined} />
    }
  }
  const textParts = readCardInfoboxParts(entry.params?.textParts)
  if (textParts) {
    richParams.text = textParts.map((part, index) => 'text' in part ? part.text :
      <LogPlayerName key={index} name={playerNames[part.playerId] ?? '?'} color={playerColors.get(part.playerId)} />)
  }
  if (params && typeof params.action === 'string') {
    params.action = resolveMaybeTranslationKey(locale, params.action)
  }
  if (params && (entry.key === 'log.guestGranted' || entry.key === 'log.guestVoided') && typeof params.cardId === 'string') {
    params.card = resolveCardDisplayName(locale, params.cardId)
  }
  if (params && entry.key === 'log.guestDispatched' && typeof params.space === 'string') {
    params.space = resolveMaybeTranslationKey(locale, params.space)
  }
  if (params && entry.key === 'log.cardTriggered') {
    const details: string[] = []
    // A card triggered by its own action already names that card.
    if (typeof params.triggerAction === 'string' && params.triggerAction
      && cardActionSourceCardId(params.triggerAction) !== params.cardId) {
      details.push(resolveMaybeTranslationKey(locale, params.triggerAction))
    }
    if (params.replacement === true) details.push(t(locale, 'log.cardTriggerReplacement'))
    if (params.optional === true) details.push(t(locale, 'log.cardTriggerOptional'))
    if (params.declined === true) details.push(t(locale, 'log.cardTriggerDeclined'))
    params.detail = details.length ? ` (${details.join(translateMessage(locale, "ui.copy.components_board_log_rendering.separator_ea2772"))})` : ''
  }
  if (params && entry.key === 'log.futureMeepleResolved') {
    if (params.roomType === 'wood' || params.roomType === 'clay' || params.roomType === 'stone') {
      params.roomType = ` ${houseTypeLabel(locale, params.roomType)}`
    } else {
      params.roomType = ''
    }
  }
  if (params && entry.key === 'log.workerReturned' && typeof params.destination === 'string') {
    if (params.destination === 'home' && typeof params.fromSpace === 'string') {
      templateKey = 'log.workerRecalledHome'
      params.fromSpace = resolveMaybeTranslationKey(locale, params.fromSpace)
    } else {
      params.destination = workerDestinationLabel(locale, params.destination)
    }
  }
  if (params && entry.key === 'log.parentMotherScheduled' && typeof params.reward === 'string') {
    params.reward = parentMotherRewardLabel(locale, params.reward)
  }
  if (
    params &&
    (entry.key === 'log.playImprovement' ||
      entry.key === 'log.playMinorImprovement' ||
      entry.key === 'log.playOccupation')
  ) {
    const isOccupation = entry.key === 'log.playOccupation'
    const raw = isOccupation ? params.occupations : params.improvements
    const ids = Array.isArray(raw) ? raw : String(raw ?? '').split(',')
    const names = ids
      .map((id) => resolveCardDisplayName(locale, String(id).trim()))
      .filter((name) => name)
    const joined = joinCardNames(locale, names)
    if (isOccupation) params.occupations = joined
    else params.improvements = joined
    params.returned = ''
    params.via = ''
    const costResources = params.costResources as PaymentResourceMap | undefined
    const seasonalParts = renderSeasonalCostAdjustments(locale, params.seasonalAdjustments as SeasonalAdjustment[] | undefined)
    if (costResources && typeof costResources === 'object') {
      richParams.cost = (
        <>
          {' '}
          {renderRichTemplate(
            locale,
            'log.costs',
            {},
            { resources: <ResourceLine locale={locale} mode="payment" resources={costResources}
              emptyLabel={seasonalParts.length ? '0' : undefined} /> },
          )}
          {seasonalParts.map((part, index) => <Fragment key={index}>{' · '}{part}</Fragment>)}
        </>
      )
    } else {
      params.cost = ''
    }
    if (!isOccupation) {
      const returnedCardsRaw = params.returnedCards
      const returnedCardIds = Array.isArray(returnedCardsRaw)
        ? returnedCardsRaw.map((id) => String(id).trim()).filter(Boolean)
        : typeof returnedCardsRaw === 'string'
          ? returnedCardsRaw
              .split(',')
              .map((id) => id.trim())
              .filter(Boolean)
          : []
      if (returnedCardIds.length > 0) {
        const returnedNames = returnedCardIds.map((id) => resolveCardDisplayName(locale, id))
        params.returned = ` ${t(locale, 'log.returns', {
          cards: joinCardNames(locale, returnedNames),
        })}`
      }
    }
    const bonusSourcesRaw = params.bonusSources
    const bonusSourceIds = Array.isArray(bonusSourcesRaw)
      ? bonusSourcesRaw.map((id) => String(id).trim()).filter(Boolean)
      : []
    if (bonusSourceIds.length > 0) {
      const refs = bonusSourceIds
        .map((id) => resolveCardRef(locale, id))
        .filter((ref): ref is CardRef => ref !== null)
      if (refs.length > 0) {
        richParams.via = (
          <>
            {' · '}
            {renderRichTemplate(
              locale,
              'log.bonusSources',
              {},
              { cards: joinCardRefs(locale, refs) },
            )}
          </>
        )
      }
    }
  }
  if (
    params &&
    params.cardId &&
    (entry.key === 'log.cardEffectGain' ||
      entry.key === 'log.cardEffectPay' ||
      templateKey === 'log.cardPersonPlaced' ||
      templateKey === 'log.workerMovedToCard' ||
      entry.key === 'log.cardEffectBonusVp' ||
      entry.key === 'log.cardEffectOtherPlayersGain' ||
      entry.key === 'log.salterFutureFood')
  ) {
    params.cardId = resolveCardDisplayName(locale, String(params.cardId))
  }
  if (params && entry.key === 'log.cardEffectGain' && typeof params.gain === 'object') {
    richParams.gain = (
      <ResourceLine locale={locale} resources={params.gain as Partial<Resource>} />
    )
  }
  if (params && entry.key === 'log.cardEffectPay' && typeof params.cost === 'object') {
    const seasonalParts = renderSeasonalCostAdjustments(locale, params.seasonalAdjustments as SeasonalAdjustment[] | undefined)
    richParams.cost = (
      <>
        <ResourceLine locale={locale} mode="payment" resources={params.cost as PaymentResourceMap}
          emptyLabel={seasonalParts.length ? '0' : undefined} />
        {seasonalParts.map((part, index) => <Fragment key={index}>{' · '}{part}</Fragment>)}
      </>
    )
  }
  if (params && entry.key === 'log.bakeBread') {
    params.source = ''
    if (typeof params.sourceCard === 'string') {
      const card = resolveCardDisplayName(locale, params.sourceCard)
      params.source = ` ${t(locale, 'log.bakeBreadSourceCard', { card })}`
    } else if (typeof params.sourceActionId === 'string') {
      const actionKey = `actions.${params.sourceActionId}.name`
      const translated = t(locale, actionKey)
      const action = translated === actionKey ? String(params.sourceActionId) : translated
      params.source = ` ${t(locale, 'log.bakeBreadSourceAction', { action })}`
    }
  }
  if (params && entry.key === 'log.harvestHeatingWaived' && typeof params.season === 'string') {
    params.season = t(locale, `ui.seasons.${params.season}`)
  }
  if (params && entry.key === 'log.cardEffectBonusVp') {
    richParams.bonusVp = <ResourceLine locale={locale} resources={{}} bonusVp={1} />
  }
  if (
    params &&
    (entry.key === 'log.harvestReapDetail' ||
      entry.key === 'log.harvestFeedDetail' ||
      entry.key === 'log.harvestBreedDetail' ||
      entry.key === 'log.reorganizeDiscard') &&
    typeof params.resources === 'object'
  ) {
    richParams.resources = (
      <ResourceLine locale={locale} resources={params.resources as Partial<Resource>} />
    )
  }
  if (
    params &&
    entry.key === 'log.harvestFeedConvert' &&
    typeof params.cost === 'object' &&
    typeof params.food === 'object'
  ) {
    if (typeof params.source === 'string') {
      params.source = params.source === '__basic__'
        ? t(locale, 'ui.harvestFeedBasicSource')
        : resolveCardDisplayName(locale, params.source)
    }
    richParams.cost = (
      <ResourceLine locale={locale} resources={params.cost as Partial<Resource>} />
    )
    richParams.food = (
      <ResourceLine locale={locale} resources={params.food as Partial<Resource>} />
    )
  }
  if (
    params &&
    entry.key === 'log.cardEffectOtherPlayersGain' &&
    typeof params.gain === 'object'
  ) {
    richParams.gain = (
      <ResourceLine locale={locale} resources={params.gain as Partial<Resource>} />
    )
  }
  if (
    params &&
    (entry.key === 'log.actionAccumulated' || entry.key === 'log.resourceAccumulated') &&
    typeof params.resources === 'object'
  ) {
    richParams.resources = (
      <ResourceLine locale={locale} resources={params.resources as Partial<Resource>} />
    )
    if (entry.key === 'log.resourceAccumulated') {
      richParams.target = resolveAccumulationTarget(locale, params, richParams.player)
    }
  }
  if (params && entry.key === 'log.cardResourcePairsStored' && Array.isArray(params.pairs)) {
    const pairResources = params.pairs.filter(isRecord) as Array<Partial<Resource>>
    richParams.pairs = (
      <>
        {pairResources.map((resources, index) => (
          <Fragment key={`pair-${index}`}>
            {index > 0 ? ' · ' : null}
            <ResourceLine locale={locale} resources={resources} />
          </Fragment>
        ))}
      </>
    )
  }
  if (params) {
    richResourceParamKeys.forEach((key) => {
      if (isRecord(params[key])) {
        richParams[key] = (
          <ResourceLine locale={locale} resources={params[key] as Partial<Resource>}
            emptyLabel={entry.key === 'log.actionAccumulated' && Array.isArray(params.seasonalAdjustments) ? '0' : undefined} />
        )
      }
    })
    cardDisplayParamKeys.forEach((key) => {
      if (typeof params[key] === 'string') {
        params[key] = resolveCardDisplayName(locale, params[key])
      }
    })
  }
  if (params && params.detailParts && templateKey === 'log.actionDetail') {
    const detailParts = params.detailParts as ActionDetailParts
    const grantSeason = detailParts.seasonalGrant
      ? t(locale, `ui.seasons.${detailParts.seasonalGrant.season}`) : undefined
    const effects: ReactNode[] = []
    const effectData = detailParts.effects ?? {}
    if (effectData.buildRoom) {
      effects.push(t(locale, 'log.effectBuildRoom', { count: effectData.buildRoom }))
    }
    if (effectData.buildStables) {
      effects.push(t(locale, grantSeason ? 'log.seasonalStables' : 'log.effectBuildStables', {
        count: effectData.buildStables,
        ...(grantSeason ? { season: grantSeason } : {}),
      }))
    }
    if (effectData.growFamily) {
      effects.push(t(locale, 'log.effectGrowFamily', { count: effectData.growFamily }))
    }
    if (effectData.plow) {
      effects.push(t(locale, 'log.effectPlow', { count: effectData.plow }))
    }
    if (effectData.sowGrain) {
      effects.push(t(locale, 'log.effectSowGrain', { count: effectData.sowGrain }))
    }
    if (effectData.sowVegetable) {
      effects.push(
        t(locale, 'log.effectSowVegetable', { count: effectData.sowVegetable }),
      )
    }
    if (effectData.renovate) {
      effects.push(
        t(locale, 'log.effectRenovate', {
          from: houseTypeLabel(locale, effectData.renovate.from),
          to: houseTypeLabel(locale, effectData.renovate.to),
        }),
      )
    }
    if (effectData.fencing) {
      effects.push(t(locale, 'log.effectFencing', { count: effectData.fencing }))
    }
    if (effectData.palisading) {
      effects.push(t(locale, 'log.effectPalisading', { count: effectData.palisading }))
    }
    if (effectData.improvements && effectData.improvements.length > 0) {
      const refs = effectData.improvements
        .map((id) => resolveCardRef(locale, id))
        .filter((ref): ref is CardRef => ref !== null)
      effects.push(
        <>
          {renderRichTemplate(
            locale,
            'log.effectImprovement',
            {},
            { improvements: joinCardRefs(locale, refs) },
          )}
        </>,
      )
    }
    if (effectData.minorImprovements && effectData.minorImprovements.length > 0) {
      const refs = effectData.minorImprovements
        .map((id) => resolveCardRef(locale, id))
        .filter((ref): ref is CardRef => ref !== null)
      effects.push(
        <>
          {renderRichTemplate(
            locale,
            'log.effectMinorImprovement',
            {},
            { improvements: joinCardRefs(locale, refs) },
          )}
        </>,
      )
    }
    if (effectData.startPlayer) {
      effects.push(t(locale, 'log.effectStartPlayer'))
    }
    if (effectData.bakeBread) {
      effects.push(
        t(locale, 'log.effectBakeBread', {
          count: effectData.bakeBread.count,
          food: effectData.bakeBread.food,
        }),
      )
    }
    const bonusSourceRefs = (detailParts.bonusSources ?? [])
      .map((id) => resolveCardRef(locale, id))
      .filter((ref): ref is CardRef => ref !== null)
    const segments: ReactNode[] = []
    const seasonalParts = renderSeasonalCostAdjustments(locale, detailParts.seasonalAdjustments)
    if (
      detailParts.gains &&
      Object.values(detailParts.gains).some((value) => (value ?? 0) > 0)
    ) {
      segments.push(
        ...renderRichTemplate(
          locale,
          grantSeason ? 'log.seasonalGains' : 'log.gains',
          grantSeason ? { season: grantSeason } : {},
          { resources: <ResourceLine locale={locale} resources={detailParts.gains} /> },
        ),
      )
    }
    if (
      detailParts.costs &&
      (Object.values(detailParts.costs).some((value) => (value ?? 0) > 0) || seasonalParts.length > 0)
    ) {
      segments.push(
        ...renderRichTemplate(
          locale,
          'log.costs',
          {},
          { resources: <ResourceLine locale={locale} mode="payment" resources={detailParts.costs} emptyLabel="0" /> },
        ),
      )
    }
    segments.push(...seasonalParts)
    if (effects.length > 0) {
      segments.push(
        ...renderRichTemplate(
          locale,
          'log.effects',
          {},
          {
            effects: (
              <>
                {effects.map((effect, effectIndex) => (
                  <Fragment key={`effect-${effectIndex}`}>
                    {effectIndex > 0 ? ' · ' : null}
                    {effect}
                  </Fragment>
                ))}
              </>
            ),
          },
        ),
      )
    }
    if (bonusSourceRefs.length > 0) {
      segments.push(
        ...renderRichTemplate(
          locale,
          'log.bonusSources',
          {},
          { cards: joinCardRefs(locale, bonusSourceRefs) },
        ),
      )
    }
    richParams.detail =
      segments.length > 0 ? (
        <>
          {' · '}
          {segments.map((segment, segmentIndex) => (
            <Fragment key={`detail-${segmentIndex}`}>
              {segmentIndex > 0 ? ' · ' : null}
              {segment}
            </Fragment>
          ))}
        </>
      ) : (
        ''
      )
  }

  const cardRefs = cardIds
    .map((id) => resolveCardRef(locale, id))
    .filter((ref): ref is CardRef => ref !== null)
  const textParams = params
    ? (Object.fromEntries(
        Object.entries(params).filter(
          ([, value]) => typeof value === 'string' || typeof value === 'number',
        ),
      ) as Record<string, string | number>)
    : undefined
  const parts = renderRichTemplate(locale, templateKey, textParams ?? {}, richParams)
  if (entry.key === 'log.actionAccumulated' && params) {
    const seasonalDetails = accumulationSeasonDetails(locale, params)
    if (seasonalDetails.length > 0) {
      const normal = isRecord(params.normalResources)
        ? Object.fromEntries(Object.entries(params.normalResources).filter((entry): entry is [string, number] => typeof entry[1] === 'number')) : {}
      parts.push(...renderRichTemplate(locale, 'log.seasonalAccumulationDetail', {}, {
        normal: <ResourceLine locale={locale} resources={normal} emptyLabel="0" />,
        adjustments: <>{seasonalDetails}</>,
      }))
    }
  }
  const plainText = t(locale, templateKey, templateKey === entry.key ? stringifyParams(entry.params) : textParams)
  return { parts, cardRefs, plainText }
}
