// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { t } from '../../../shared/i18n'
import type { AuthUser, useAuth } from '../../contexts/AuthContext'
import { LocaleContext } from '../../contexts/LocaleContext'
import { WorkshopPage } from '../WorkshopPage'

const { apiFetch, user } = vi.hoisted(() => ({
  apiFetch: vi.fn<ReturnType<typeof useAuth>['apiFetch']>(),
  user: { id: 'workshop-sandbox', username: 'sandbox', displayName: 'Sandbox' } satisfies AuthUser,
}))
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ user, apiFetch }) }))
afterEach(() => { cleanup(); vi.resetAllMocks(); window.history.replaceState(null, '', '/') })

it('shows the chosen player count and decks as checked inputs and saves the change', async () => {
  window.history.replaceState(null, '', '/?page=workshop&view=sandbox')
  const saved: unknown[] = []
  apiFetch.mockImplementation(async (path, init) => {
    if (init?.method === 'POST') saved.push(JSON.parse(String(init.body)))
    return Response.json({ ok: true, cards: [], settings: { player_count: 3, deck_ids: ['A', 'B'] } })
  })
  render(
    <LocaleContext.Provider value={{ locale: 'en', setLocale: vi.fn(), t: (key, params) => t('en', key, params) }}>
      <WorkshopPage />
    </LocaleContext.Provider>,
  )
  fireEvent.click(await screen.findByRole('button', { name: 'Reset Sandbox', exact: true }))

  const players = screen.getByRole('group', { name: 'Player Count' })
  expect(within(players).getByRole('radio', { name: '3 Players' })).toBeChecked()
  expect(within(players).getByRole('radio', { name: '2 Players' })).not.toBeChecked()
  const decks = screen.getByRole('group', { name: 'Default Decks' })
  expect(within(decks).getAllByRole('checkbox', { checked: true }).map(box => box.closest('label')?.textContent)).toEqual(['A', 'B'])

  fireEvent.click(within(decks).getByRole('checkbox', { name: 'A' }))
  const last = within(decks).getByRole('checkbox', { name: 'B' })
  expect(last).toBeChecked()
  expect(last).toBeDisabled()
  fireEvent.click(within(decks).getByRole('checkbox', { name: 'C' }))
  fireEvent.click(within(players).getByRole('radio', { name: '2 Players' }))
  fireEvent.click(screen.getByRole('button', { name: 'Apply to Sandbox', exact: true }))

  await waitFor(() => { expect(saved).toHaveLength(1) })
  expect(saved[0]).toMatchObject({ settings: { player_count: 2, deck_ids: ['B', 'C'] } })
})
