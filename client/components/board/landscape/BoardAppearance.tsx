import { t, type Locale } from '../../../../shared/i18n'
import { setBoardPreferences, useBoardPreferences } from './preferences'
import { landscapes, type Landscape } from './sites'
import './appearance.css'

export function BoardAppearance({ locale }: { locale: Locale }) {
  const { style, paused } = useBoardPreferences()
  const title = t(locale, 'ui.boardStyle.title')
  const motion = t(locale, paused ? 'ui.boardStyle.play' : 'ui.boardStyle.pause')
  return (
    <div role="group" aria-label={title} className="board-appearance">
      <span>{title}</span>
      <button
        type="button"
        className="board-appearance__motion"
        aria-label={motion}
        title={motion}
        onClick={() => setBoardPreferences({ paused: !paused })}
      >
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <path fill="currentColor" d={paused ? 'M5 2L18 10 5 18Z' : 'M4 3H8V17H4ZM12 3H16V17H12Z'} />
        </svg>
      </button>
      {(Object.keys(landscapes) as Landscape[]).map((name) => (
        <button
          key={name}
          type="button"
          data-landscape-option={name}
          aria-pressed={style === name}
          onClick={() => setBoardPreferences({ style: name })}
        >
          <svg viewBox="0 0 30 24" aria-hidden="true">
            {name === 'valley' ? (
              <>
                <path d="M2 15L9 5l5 7 6-10 9 14z" fill="#60998a" />
                <path d="M14 16L24 11l4 3v7H14zM4 19v-7l6-5 6 5v7" fill="#ffdfa2" />
                <path d="M2 13l8-8 8 8M15 15l8-6 6 6" fill="#ce622b" stroke="#89441d" strokeWidth="1.5" />
                <path d="M8 20v-6h4v6m8 1v-5h3v5" fill="#734321" />
              </>
            ) : name === 'ink' ? (
              <>
                <g stroke="#402c1d" strokeLinejoin="round" strokeWidth="1.4">
                  <path d="M5 22L6 18L13 14L23 16L27 22" fill="#9d4226" />
                  <path d="M9 9L10 15L17 19L21 15L21 12L24 12L20 7Z" fill="#f5c083" />
                  <path d="M8 11L9 5L19 5L22 9L17 9L14 12L14 15L10 14Z" fill="#774523" />
                  <path d="M5 9L10 7L11 3L19 2L21 6L27 7Q25 10 5 10Z" fill="#f5c253" />
                  <path d="M17 12L19 11M19 15H21M10 17L16 21L19 17" fill="none" />
                </g>
              </>
            ) : (
              <>
                <path d="M0 21Q9 7 30 15V22H0" fill="#7da233" />
                <path d="M14 20V8" stroke="#66401f" strokeWidth="3" />
                <path d="M9 14C-1 14 4 6 8 6C10 -2 21 0 21 6C30 9 22 17 16 14" fill="#396e3a" />
                <path d="M6 9Q8 4 13 4Q19 3 20 8Q14 5 9 12" fill="#a3c64a" />
              </>
            )}
          </svg>
          {t(locale, landscapes[name])}
        </button>
      ))}
    </div>
  )
}
