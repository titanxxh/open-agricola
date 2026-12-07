// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PageRouter } from '../PageRouter'
import { AuthProvider } from '../../contexts/AuthProvider'

vi.mock('../../contexts/LocaleContext', () => ({
  useCurrentLocale: () => 'zh',
    useLocale: () => ({
    locale: 'zh',
    setLocale: vi.fn(),
    t: (key: string) => key,
  }),
}))

vi.mock('../LoginPage', () => ({
  LoginPage: () => <label>用户名<input /></label>,
}))

vi.mock('../OnboardingPage', () => ({
  OnboardingPage: () => <div>Onboarding Page</div>,
}))

vi.mock('../LobbyPage', () => ({
  LobbyPage: () => <div>Lobby Page</div>,
}))

vi.mock('../SettingsPage', () => ({
  SettingsPage: () => <div>Settings Page</div>,
}))

vi.mock('../../components/common/MobileTabBar', () => ({
  MobileTabBar: ({ current, onNavigate }: { current: string; onNavigate: (tab: string) => void }) => (
    <nav data-current={current}>
      Mobile Tab Bar
      <button type="button" onClick={() => onNavigate('lobby')}>Lobby tab</button>
    </nav>
  ),
}))

vi.mock('../../components/common/GameLoadScreen', () => ({
  GameLoadScreen: ({ label }: { label: string }) => (
    <a href="/" aria-label="platform.backToLobbyPlain">{label}</a>
  ),
}))

vi.mock('../encyclopedia/EncyclopediaPage', () => ({
  EncyclopediaPage: () => <main>Encyclopedia Page</main>,
}))

vi.mock('../../sandbox', () => ({
  SandboxAppLazy: () => {
    throw new Promise(() => {})
  },
}))

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  window.history.replaceState(null, '', '/')
})

const renderWithAuth = () => render(<AuthProvider><PageRouter /></AuthProvider>)

const stubMe = (data: { ok: boolean; user?: { id: string; username: string; displayName: string } }) => {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (url.endsWith('/api/auth/me')) {
      return new Response(JSON.stringify(data), { status: data.ok ? 200 : 401 })
    }
    return new Response(JSON.stringify({ ok: true }))
  }))
}

describe('PageRouter auth routes', () => {
  it('allows unauthenticated users to access onboarding', async () => {
    stubMe({ ok: false })
    window.history.replaceState(null, '', '/?page=onboarding')

    renderWithAuth()

    expect(await screen.findByText('Onboarding Page')).toBeInTheDocument()
  })

  it('redirects authenticated users from onboarding to lobby', async () => {
    stubMe({ ok: true, user: { id: 'u1', username: 'host', displayName: 'Host' } })
    window.history.replaceState(null, '', '/?page=onboarding')

    renderWithAuth()

    expect(await screen.findByText('Lobby Page')).toBeInTheDocument()
    await waitFor(() => expect(window.location.pathname + window.location.search).toBe('/'))
  })

  it('preserves OAuth errors for authenticated users instead of silently returning home', async () => {
    stubMe({ ok: true, user: { id: 'u1', username: 'host', displayName: 'Host' } })
    window.history.replaceState(null, '', '/?page=login&authError=not_authenticated')
    renderWithAuth()
    expect(await screen.findByText('Settings Page')).toBeInTheDocument()
    await waitFor(() => expect(window.location.search).toBe('?page=settings&authError=not_authenticated'))
  })

  it('normalizes authenticated login page back to lobby navigation', async () => {
    stubMe({ ok: true, user: { id: 'u1', username: 'host', displayName: 'Host' } })
    window.history.replaceState(null, '', '/?page=login')

    renderWithAuth()

    expect(await screen.findByText('Lobby Page')).toBeInTheDocument()
    await waitFor(() => expect(window.location.pathname + window.location.search).toBe('/'))
    expect(screen.getByText('Mobile Tab Bar')).toBeInTheDocument()
  })

  it('keeps the native home link while the workshop chunk loads', async () => {
    stubMe({ ok: true, user: { id: 'u1', username: 'host', displayName: 'Host' } })
    window.history.replaceState(null, '', '/?page=workshop')

    renderWithAuth()

    expect(await screen.findByText('Mobile Tab Bar')).toBeVisible()
    expect(screen.getByRole('link', {
      name: 'platform.backToLobbyPlain',
    })).toBeVisible()
  })

  it('returns authenticated replay login to the preserved anchor', async () => {
    stubMe({ ok: true, user: { id: 'u1', username: 'host', displayName: 'Host' } })
    window.history.replaceState(
      null,
      '',
      '/?page=login&room=completed-room&step=4&frame=hash'
        + '&perspective=p1&bugReport=draft-1',
    )

    renderWithAuth()

    await waitFor(() => {
      expect(Object.fromEntries(new URLSearchParams(window.location.search)))
        .toEqual({
          room: 'completed-room',
          step: '4',
          frame: 'hash',
          perspective: 'p1',
          bugReport: 'draft-1',
        })
    })
  })

  it('routes a pending hotseat deal to the game page', async () => {
    stubMe({ ok: true, user: { id: 'u1', username: 'host', displayName: 'Host' } })
    window.history.replaceState(null, '', '/?hotseat=1&maxPlayers=4')

    renderWithAuth()

    await waitFor(() => expect(screen.queryByText('Lobby Page')).toBeNull())
  })

  describe('encyclopedia without an account', () => {
    it.each([
      ['a signed-out visitor', () => stubMe({ ok: false })],
      ['an unreachable auth API', () => vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch') }))],
      ['an auth request that never settles', () => vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => {})))],
    ])('opens the catalog and a shared card link for %s', async (_case, stubAuth) => {
      for (const url of ['/?page=encyclopedia', '/?page=encyclopedia&entry=card%3AA004_Baseboards']) {
        stubAuth()
        window.history.replaceState(null, '', url)

        const view = renderWithAuth()

        expect(await screen.findByText('Encyclopedia Page')).toBeInTheDocument()
        expect(screen.queryByLabelText('用户名')).toBeNull()
        expect(window.location.search).toBe(url.slice(1))
        view.unmount()
      }
    })

    it('shows the main navigation on the encyclopedia and keeps the login gate on the other tabs', async () => {
      stubMe({ ok: false })
      window.history.replaceState(null, '', '/?page=encyclopedia')

      renderWithAuth()

      expect(await screen.findByText('Encyclopedia Page')).toBeInTheDocument()
      expect(screen.getByText('Mobile Tab Bar')).toHaveAttribute('data-current', 'encyclopedia')

      fireEvent.click(screen.getByRole('button', { name: 'Lobby tab' }))

      expect(await screen.findByLabelText('用户名')).toBeInTheDocument()
      expect(screen.queryByText('Encyclopedia Page')).toBeNull()
      expect(window.location.search).toBe('')
    })

    it('keeps the encyclopedia for signed-in players', async () => {
      stubMe({ ok: true, user: { id: 'u1', username: 'host', displayName: 'Host' } })
      window.history.replaceState(null, '', '/?page=encyclopedia')

      renderWithAuth()

      expect(await screen.findByText('Encyclopedia Page')).toBeInTheDocument()
      await waitFor(() => expect(screen.queryByText('Lobby Page')).toBeNull())
    })
  })

  it('does not bypass login for arbitrary ws rooms with player and devMode params', async () => {
    stubMe({ ok: false })
    window.history.replaceState(null, '', '/?page=game&transport=ws&room=abc123&player=p1&devMode=1')

    renderWithAuth()

    expect(await screen.findByLabelText('用户名')).toBeVisible()
  })
})
