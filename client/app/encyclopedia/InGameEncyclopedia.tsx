import { lazy, Suspense, useId, useState } from 'react'
import { t, type Locale } from '../../../shared/i18n'
import { AppErrorBoundary } from '../AppErrorBoundary'
import { EncyclopediaLoadError } from './EncyclopediaLoadError'
import { initialEncyclopediaAttention, nextEncyclopediaAttention } from './encyclopedia-attention'
import { useModalDialog } from '../../hooks/useModalDialog'

const loadContent = () => import('./InGameEncyclopediaContent').then(m => ({ default: m.InGameEncyclopediaContent }))
let ContentLazy = lazy(loadContent)

type InGameEncyclopediaProps = {
  locale: Locale
  openedWindow: string | null
  attentionWindow: string | null
  onClose: () => void
}

export function InGameEncyclopedia({ locale, openedWindow, attentionWindow, onClose }: InGameEncyclopediaProps) {
  const dialogRef = useModalDialog()
  const titleId = useId()
  const [contentAttempt, setContentAttempt] = useState(0)
  const [attention, setAttention] = useState(() => initialEncyclopediaAttention(openedWindow))
  const nextAttention = nextEncyclopediaAttention(attention, attentionWindow)
  if (nextAttention !== attention) setAttention(nextAttention)

  const close = () => {
    dialogRef.current?.close()
    onClose()
  }
  const backToGame = (variant: 'primary' | 'secondary') => (
    <button type="button" className={`btn-${variant}`} onClick={close}>{t(locale, 'ui.encyclopedia.inGame.backToGame')}</button>
  )

  return (
    <dialog
      ref={dialogRef}
      className="encyclopedia-in-game"
      aria-labelledby={titleId}
      onCancel={(event) => {
        if (event.target !== event.currentTarget) return
        event.preventDefault()
        close()
      }}
      onClick={(event) => { if (event.target === event.currentTarget) close() }}
    >
      <div className="encyclopedia-in-game__panel">
        <header className="encyclopedia-in-game__header">
          <h2 id={titleId} className="encyclopedia-in-game__title">{t(locale, 'ui.encyclopedia.title')}</h2>
          <button type="button" className="btn-secondary" aria-label={t(locale, 'ui.encyclopedia.inGame.close')} onClick={close}>
            {t(locale, 'ui.close')}
          </button>
        </header>
        <div className="encyclopedia-in-game__attention" data-pending={attention.pending ? 'true' : undefined}>
          <p className="encyclopedia-in-game__status" role="status">
            {attention.pending ? t(locale, 'ui.encyclopedia.inGame.attention') : null}
          </p>
          {attention.pending ? backToGame('primary') : null}
        </div>
        <div className="encyclopedia-in-game__body">
          <AppErrorBoundary
            key={contentAttempt}
            fallback={(
              <EncyclopediaLoadError
                locale={locale}
                onRetry={() => {
                  ContentLazy = lazy(loadContent)
                  setContentAttempt(attempt => attempt + 1)
                }}
              >
                {backToGame('secondary')}
              </EncyclopediaLoadError>
            )}
          >
            <Suspense fallback={<p className="encyclopedia-page__loading" role="status">{t(locale, 'platform.loading')}</p>}>
              <ContentLazy locale={locale} onBackToGame={close} />
            </Suspense>
          </AppErrorBoundary>
        </div>
      </div>
    </dialog>
  )
}
