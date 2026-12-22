import { revisedDeckPoolNotice, type RevisedDeckPool } from './revised-deck-setup'
import type { Translate } from './classic-card-setup'

type Props = {
  t: Translate
  pool: RevisedDeckPool
  onDeckToggle: (deck: string) => void
}

export function RevisedDeckSetup({ t, pool, onDeckToggle }: Props) {
  if (pool.status !== 'ready') return null
  const notice = revisedDeckPoolNotice(t, pool)
  return (
    <>
      <fieldset className="card-edition-field">
        <legend>{t('platform.sandboxDecks')}</legend>
        {pool.decks.map(({ deck, occupation, minor }) => {
          const checked = pool.selectedDeckIds.includes(deck)
          return (
            <label key={deck}>
              <input
                type="checkbox"
                checked={checked}
                disabled={checked && pool.selectedDeckIds.length === 1}
                onChange={() => onDeckToggle(deck)}
              />
              {t('platform.classicDeckCount', { deck, occupations: occupation, minors: minor })}
            </label>
          )
        })}
      </fieldset>
      {notice && <p role="status" className="card-edition-notice">{notice}</p>}
    </>
  )
}
