// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { LOCAL_SANDBOX_STATUS } from '../../local-sandbox/workshop-launch'
import { PrereleaseSandboxPage } from '../PrereleaseSandboxPage'

vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' }, loading: false }) }))
vi.mock('../../contexts/LocaleContext', () => {
  const t = (key: string, params?: Record<string, string | number>) => params?.count === undefined ? key : `${key}:${params.count}`
  return { useCurrentLocale: () => 'en', useLocale: () => ({ t }) }
})
vi.mock('../../local-sandbox/opaque-worker', () => ({ prefetchLocalSandboxEngine: vi.fn() }))
vi.mock('../../components/common/BrandMark', () => ({ BrandMark: () => null }))
const fetched = vi.fn<typeof fetch>()

beforeEach(() => { vi.stubGlobal('fetch', fetched) })
afterEach(() => {
  cleanup(); vi.unstubAllGlobals(); fetched.mockReset()
  window.localStorage.clear(); window.sessionStorage.clear()
})

const stashedConfig = () => JSON.parse(window.sessionStorage.getItem('open-agricola-local-sandbox-config') ?? 'null') as
  { owner: string; config: { deckIds: string[]; playerCount: number; cards: unknown[]; instanceId: string } } | null

function chooseOnlyFghDecks() {
  const decks = screen.getByRole('group', { name: 'platform.sandboxDecks' })
  for (const deck of ['A', 'B', 'C', 'D', 'E']) fireEvent.click(within(decks).getByRole('button', { name: deck }))
  return decks
}

it('starts a browser sandbox from only the F/G/H decks without calling the server', () => {
  render(<PrereleaseSandboxPage />)
  const decks = chooseOnlyFghDecks()
  expect(within(decks).getAllByRole('button', { pressed: true }).map(button => button.textContent)).toEqual(['F', 'G', 'H'])

  fireEvent.click(screen.getByRole('button', { name: 'platform.startSandbox' }))

  const stashed = stashedConfig()
  expect(stashed?.owner).toBe('u1')
  expect(stashed?.config).toMatchObject({ deckIds: ['F', 'G', 'H'], playerCount: 2, cards: [] })
  expect(screen.getByTitle('platform.sandbox')).toHaveAttribute('src', expect.stringContaining('localSandbox=1'))
  expect(screen.getByTitle('platform.sandbox').getAttribute('src')).not.toContain('freshSandbox=1')
  expect(fetched).not.toHaveBeenCalled()
  expect(screen.queryByRole('textbox')).toBeNull()
})

it('restarts fresh, keeps the chosen settings for the next visit and shows a failed launch', () => {
  const { unmount } = render(<PrereleaseSandboxPage />)
  chooseOnlyFghDecks()
  fireEvent.click(within(screen.getByRole('group', { name: 'platform.sandboxPlayerCount' })).getByRole('button', { name: 'platform.sandboxPlayerCountOption:3' }))
  fireEvent.click(screen.getByRole('button', { name: 'platform.startSandbox' }))
  fireEvent.click(screen.getByRole('button', { name: 'platform.restartSandbox' }))
  const frame = screen.getByTitle('platform.sandbox') as HTMLIFrameElement
  expect(frame.getAttribute('src')).toContain('freshSandbox=1')

  const launchId = stashedConfig()!.config.instanceId
  act(() => {
    window.dispatchEvent(new MessageEvent('message', { origin: window.location.origin, source: frame.contentWindow,
      data: { type: LOCAL_SANDBOX_STATUS, kind: 'failed', launchId, instanceId: launchId, error: 'deal failed' } }))
  })
  expect(screen.getByRole('alert')).toHaveTextContent('deal failed')

  unmount()
  render(<PrereleaseSandboxPage />)
  expect(within(screen.getByRole('group', { name: 'platform.sandboxDecks' })).getAllByRole('button', { pressed: true })
    .map(button => button.textContent)).toEqual(['F', 'G', 'H'])
  expect(within(screen.getByRole('group', { name: 'platform.sandboxPlayerCount' })).getByRole('button', { pressed: true }))
    .toHaveTextContent('platform.sandboxPlayerCountOption:3')
})
