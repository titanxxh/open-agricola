// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { t } from '../../../shared/i18n'
import type { AuthUser, useAuth } from '../../contexts/AuthContext'
import { LocaleContext } from '../../contexts/LocaleContext'
import { loadCardsManifest } from '../../services/card-meta'
import { cardsManifestFixture } from '../../__tests__/cards-manifest-fixture'
import { WorkshopPage } from '../WorkshopPage'

const { apiFetch, user } = vi.hoisted(() => ({
  apiFetch: vi.fn<ReturnType<typeof useAuth>['apiFetch']>(),
  user: { id: 'workshop-author', username: 'author', displayName: 'Author' } satisfies AuthUser,
}))
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ user, apiFetch }) }))
afterEach(() => { cleanup(); vi.resetAllMocks(); window.history.replaceState(null, '', '/') })

const manifest = cardsManifestFixture(Object.fromEntries(['A', 'B', 'C', 'D', 'E'].flatMap(deck =>
  (['occupation', 'minor'] as const).flatMap(type => Array.from({ length: 7 }, (_, index) => {
    const id = `${deck}${String(index + (type === 'occupation' ? 1 : 101)).padStart(3, '0')}_Fixture`
    return [id, { meta: { id, deck, type } }]
  })))))

describe('Workshop sandbox with revised decks', () => {
  it('shows the missing cards and blocks starting or applying a pool that cannot fill every hand', async () => {
    await loadCardsManifest(manifest)
    apiFetch.mockImplementation(async () => new Response(JSON.stringify({
      ok: true, cards: [], settings: { player_count: 2, deck_ids: ['A'] },
    })))
    render(
      <LocaleContext.Provider value={{ locale: 'en', setLocale: vi.fn(), t: (key, params) => t('en', key, params) }}>
        <WorkshopPage />
      </LocaleContext.Provider>,
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Enter Sandbox' }))
    const shortage = 'Decks A cannot fill 2 hands: need 14 occupations and 14 minor improvements, have 7 and 7 eligible cards'
    expect((await screen.findAllByText(shortage)).length).toBeGreaterThan(0)
    for (const start of screen.getAllByRole('button', { name: 'Start Sandbox' })) expect(start).toBeDisabled()

    fireEvent.click(screen.getByRole('button', { name: 'Reset Sandbox' }))
    const dialog = screen.getByRole('button', { name: 'Apply to Sandbox' }).closest('.ws-modal') as HTMLElement
    expect(await within(dialog).findByText(shortage)).toBeVisible()
    expect(within(dialog).getByRole('button', { name: 'Apply to Sandbox' })).toBeDisabled()
    fireEvent.click(within(dialog).getByRole('checkbox', { name: 'B' }))
    expect(within(dialog).queryByText(/cannot fill/)).toBeNull()
    expect(within(dialog).getByRole('button', { name: 'Apply to Sandbox' })).toBeEnabled()
  })

  it('counts the sandbox Workshop cards toward the pool', async () => {
    await loadCardsManifest(manifest)
    const sandboxCards = (['occupation', 'minor'] as const).flatMap(type => Array.from({ length: 7 }, (_, index) => ({
      id: `w-${type}-${index}`, card_id: `CUSTOM_${type}${index}`, card_type: type, name: `Custom ${type} ${index}`, description: '',
      card_json: {}, effect_code: null, art_url: null, review_status: 'unsubmitted', live: false, like_count: 0, liked_by_me: false,
    })))
    apiFetch.mockImplementation(async path => new Response(JSON.stringify({
      ok: true, cards: String(path).startsWith('/api/workshop/sandbox') ? sandboxCards : [], settings: { player_count: 2, deck_ids: ['A'] },
    })))
    render(
      <LocaleContext.Provider value={{ locale: 'en', setLocale: vi.fn(), t: (key, params) => t('en', key, params) }}>
        <WorkshopPage />
      </LocaleContext.Provider>,
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Enter Sandbox' }))
    expect(await screen.findByText(/Custom occupation 6/)).toBeVisible()
    expect(screen.queryByText(/cannot fill/)).toBeNull()
    for (const start of screen.getAllByRole('button', { name: 'Start Sandbox' })) expect(start).toBeEnabled()

    fireEvent.click(screen.getByRole('button', { name: 'Reset Sandbox' }))
    const dialog = screen.getByRole('button', { name: 'Apply to Sandbox' }).closest('.ws-modal') as HTMLElement
    expect(within(dialog).queryByText(/cannot fill/)).toBeNull()
    expect(within(dialog).getByRole('button', { name: 'Apply to Sandbox' })).toBeEnabled()
  })

  it('keeps counting a selected card after a search hides it and ignores player-restricted cards', async () => {
    await loadCardsManifest(manifest)
    const publishedCards = (['occupation', 'minor'] as const).flatMap(type => Array.from({ length: 7 }, (_, index) => ({
      id: `p-${type}-${index}`, card_id: `CUSTOM_P${type}${index}`, card_type: type, name: `Published ${type} ${index}`, description: '',
      card_json: type === 'occupation' && index === 0 ? { players: '1-2' } : {}, effect_code: null, art_url: null,
      review_status: 'approved', live: false, like_count: 0, liked_by_me: false,
    })))
    apiFetch.mockImplementation(async path => {
      const url = String(path)
      const cards = url.startsWith('/api/workshop/sandbox') || url.includes('mine') || url.includes('nothing') ? [] : publishedCards
      return new Response(JSON.stringify({ ok: true, cards, settings: { player_count: 2, deck_ids: ['A'] } }))
    })
    render(
      <LocaleContext.Provider value={{ locale: 'en', setLocale: vi.fn(), t: (key, params) => t('en', key, params) }}>
        <WorkshopPage />
      </LocaleContext.Provider>,
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Enter Sandbox' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Reset Sandbox' }))
    const dialog = screen.getByRole('button', { name: 'Apply to Sandbox' }).closest('.ws-modal') as HTMLElement
    const apply = within(dialog).getByRole('button', { name: 'Apply to Sandbox' })
    for (const box of await within(dialog).findAllByRole('checkbox', { name: /Published/ })) fireEvent.click(box)
    expect(apply).toBeEnabled()

    const search = within(dialog).getByRole('textbox')
    fireEvent.change(search, { target: { value: 'nothing' } })
    fireEvent.submit(search)
    await waitFor(() => expect(within(dialog).queryByRole('checkbox', { name: /Published/ })).toBeNull())
    expect(apply).toBeEnabled()

    fireEvent.click(within(dialog).getByRole('checkbox', { name: 'B' }))
    fireEvent.click(within(dialog).getByRole('radio', { name: /3/ }))
    expect(within(dialog).getByText(/have 20 and 21 eligible cards/)).toBeVisible()
    expect(apply).toBeDisabled()
  })
})
