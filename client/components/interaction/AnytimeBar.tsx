import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Locale } from '../../../shared/i18n'
import { t } from '../../../shared/i18n'
import type { AnytimeAction } from '../../../shared/contract/types'
import { translateCardText } from '../common/cardText'
import { getCardDisplayName } from '../common/cardText'
import { renderDescriptionPreview } from './ActionDescription'

type Props = {
  anytimeActions: AnytimeAction[]
  locale: Locale
  isInteractive: boolean
  takeAnytimeAction: (actionId: string) => void
  variant?: 'standalone' | 'inline'
  compactMobile?: boolean
}

export const AnytimeBar = ({
  anytimeActions,
  locale,
  isInteractive,
  takeAnytimeAction,
  variant = 'standalone',
  compactMobile = false,
}: Props) => {
  const [menuOpen, setMenuOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const popoverRef = useRef<HTMLDivElement>(null)
  const isCompactInline = compactMobile && variant === 'inline'
  const exchangeAction = isCompactInline ? anytimeActions.find((action) => action.id === 'exchange') : undefined
  const otherActions = exchangeAction ? anytimeActions.filter((action) => action.id !== 'exchange') : anytimeActions
  const isCompactPopover = isCompactInline && otherActions.length >= 2
  const effectiveMenuOpen = isCompactPopover && isInteractive && menuOpen

  useLayoutEffect(() => {
    if (!effectiveMenuOpen || !triggerRef.current || !popoverRef.current) return
    const popover = popoverRef.current
    const place = () => {
      if (!triggerRef.current) return
      const rect = triggerRef.current.getBoundingClientRect()
      const bottom = Math.max(8, Math.round(window.innerHeight - rect.top + 6))
      const right = Math.max(8, Math.round(window.innerWidth - rect.right))
      popover.style.bottom = `${bottom}px`
      popover.style.right = `${right}px`
    }
    place()
    window.addEventListener('resize', place)
    return () => window.removeEventListener('resize', place)
  }, [effectiveMenuOpen])

  useEffect(() => {
    if (!effectiveMenuOpen) return
    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target
      if (target instanceof Node) {
        if (triggerRef.current?.contains(target) || popoverRef.current?.contains(target)) return
      }
      setMenuOpen(false)
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false)
        triggerRef.current?.focus({ preventScroll: true })
      }
    }
    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('touchstart', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('touchstart', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [effectiveMenuOpen])

  if (anytimeActions.length === 0) return null

  const renderActionButton = (action: AnytimeAction) => (
    <button
      key={action.id}
      type="button"
      data-anytime-action-id={action.id}
      className={action.id === 'exchange' ? 'anytime-exchange-button' : undefined}
      aria-label={action.id === 'exchange' ? t(locale, 'ui.exchangeCenterTitle') : undefined}
      title={action.id === 'exchange' ? t(locale, 'ui.exchangeCenterTitle') : undefined}
      onClick={() => {
        setMenuOpen(false)
        takeAnytimeAction(action.id)
      }}
      disabled={!isInteractive}
    >
      {action.id === 'exchange' ? (
        <span className="res-icon res-icon-cook" aria-hidden="true" />
      ) : (
        <>
          {action.sourceCard && !(action.descriptionPreview?.kind === 'action' && action.descriptionPreview.labelKey === `cards.${action.sourceCard}.name` && !action.descriptionPreview.effectPreview) ? <span className="anytime-source">{getCardDisplayName(locale, action.sourceCard)}{': '}</span> : null}
          {action.descriptionPreview ? renderDescriptionPreview(locale, action.descriptionPreview) : translateCardText(
            locale,
            action.labelKey,
            action.labelParams as Record<string, string | number> | undefined,
          )}
        </>
      )}
    </button>
  )

  if (isCompactPopover) {
    const popover = effectiveMenuOpen ? (
      <div
        ref={popoverRef}
        className="anytime-compact-popover"
        role="menu"
        aria-label={t(locale, 'ui.anytimeActions')}
      >
        {otherActions.map((action) => renderActionButton(action))}
      </div>
    ) : null

    return (
      <div className="anytime-bar anytime-bar--inline anytime-bar--compact">
        {exchangeAction ? <div className="anytime-actions">{renderActionButton(exchangeAction)}</div> : null}
        <button
          ref={triggerRef}
          type="button"
          className="anytime-compact-trigger"
          aria-expanded={effectiveMenuOpen}
          aria-haspopup="menu"
          disabled={!isInteractive}
          onClick={() => setMenuOpen((open) => !open)}
        >
          {t(locale, 'ui.anytimeActions')} ({otherActions.length})
        </button>
        {popover && (typeof document !== 'undefined' ? createPortal(popover, document.body) : popover)}
      </div>
    )
  }

  return (
    <div className={`anytime-bar${variant === 'inline' ? ' anytime-bar--inline' : ''}${isCompactInline ? ' anytime-bar--compact' : ''}`}>
      {!isCompactInline ? (
        <div className="anytime-title">{t(locale, 'ui.anytimeActions')}</div>
      ) : null}
      <div className="anytime-actions">
        {anytimeActions.map((action) => renderActionButton(action))}
      </div>
    </div>
  )
}
