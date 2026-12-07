import { Fragment, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { Locale } from '../../../shared/i18n'
import type { PlayerState } from '../../../shared/contract/types'
import { PlayerCard } from '../common/PlayerCard'
import { ResourceText } from '../common/ResourceText'
import { getCardDisplayText } from '../common/cardText'
import { getCardMeta } from '../../services/card-meta'
import { escapeRegExp } from '../../utils/escape-reg-exp'
import type { CardRef } from './card-reference'

const resolveCardDesc = (locale: Locale, ref: CardRef): string => {
  const meta = getCardMeta(ref.id)
  return meta ? getCardDisplayText(locale, ref.id, meta).description : ''
}

type TooltipPosition = { top: number; left: number }

export function LogPlayerName({ name, color }: { name: string; color?: PlayerState['color'] }) {
  return color ? <span className="action-log__player-name" data-player-color={color}>{name}</span> : name
}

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

