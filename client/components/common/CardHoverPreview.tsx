import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { Locale } from '../../../shared/i18n'
import { t } from '../../../shared/i18n'

const DEFAULT_PREVIEW_WIDTH = 300
const DEFAULT_PREVIEW_HEIGHT = Math.round((DEFAULT_PREVIEW_WIDTH * 299) / 188)
const ANCHOR_GAP = 12
const VIEWPORT_MARGIN = 8

type Pos = { left: number; top: number }

const computePos = (anchor: DOMRect, devMode: boolean, width: number, height: number): Pos => {
  if (typeof window === 'undefined') return { left: 0, top: 0 }
  const vw = window.innerWidth
  const vh = window.innerHeight
  const footerH = devMode ? 44 : 0
  const totalH = height + footerH

  let left = anchor.right + ANCHOR_GAP
  if (left + width + VIEWPORT_MARGIN > vw) {
    left = anchor.left - width - ANCHOR_GAP
  }
  if (left < VIEWPORT_MARGIN) {
    left = Math.max(
      VIEWPORT_MARGIN,
      Math.min(
        vw - width - VIEWPORT_MARGIN,
        anchor.left + anchor.width / 2 - width / 2,
      ),
    )
  }

  let top = anchor.top + anchor.height / 2 - totalH / 2
  top = Math.max(VIEWPORT_MARGIN, Math.min(vh - totalH - VIEWPORT_MARGIN, top))

  return { left, top }
}

const copyBySelection = (text: string): boolean => {
  const area = document.createElement('textarea')
  area.value = text
  area.style.position = 'fixed'
  area.style.left = '-9999px'
  document.body.appendChild(area)
  area.select()
  try {
    return document.execCommand('copy')
  } catch {
    return false
  } finally {
    document.body.removeChild(area)
  }
}

type Props = {
  locale: Locale
  cardId: string
  devMode?: boolean
  anchor: DOMRect
  card: ReactNode
  width?: number
  height?: number
  className?: string
  onPreviewEnter: () => void
  onPreviewLeave: () => void
}

export const CardHoverPreview = ({
  locale,
  cardId,
  devMode = false,
  anchor,
  card,
  width = DEFAULT_PREVIEW_WIDTH,
  height = DEFAULT_PREVIEW_HEIGHT,
  className = '',
  onPreviewEnter,
  onPreviewLeave,
}: Props) => {
  const pos = useMemo(
    () => computePos(anchor, devMode, width, height),
    [anchor, devMode, width, height],
  )
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle')

  const handleCopy = useCallback(async (e: React.MouseEvent) => {
    e.stopPropagation()
    const clipboard: Clipboard | undefined = navigator.clipboard
    const copied = clipboard
      ? await clipboard.writeText(cardId).then(() => true, () => copyBySelection(cardId))
      : copyBySelection(cardId)
    setCopyState(copied ? 'copied' : 'failed')
    if (copied) setTimeout(() => setCopyState('idle'), 1500)
  }, [cardId])

  if (typeof document === 'undefined') return null

  return createPortal(
    <div
      className={['card-hover-preview', className].filter(Boolean).join(' ')}
      style={{ left: pos.left, top: pos.top, width }}
      onPointerEnter={onPreviewEnter}
      onPointerLeave={onPreviewLeave}
    >
      <div
        className="card-hover-preview-card"
        style={{ width, height }}
      >
        {card}
      </div>
      {devMode && (
        <div className="card-hover-preview-footer">
          <code className="card-hover-preview-id">{cardId}</code>
          <button
            type="button"
            className="card-hover-preview-copy"
            onClick={handleCopy}
          >
            {copyState === 'copied' ? t(locale, 'ui.cardCopied') : t(locale, 'ui.cardCopy')}
          </button>
          {copyState === 'failed' && (
            <span className="card-hover-preview-copy-error" role="alert">{t(locale, 'ui.cardCopyFailed')}</span>
          )}
        </div>
      )}
    </div>,
    document.body,
  )
}
