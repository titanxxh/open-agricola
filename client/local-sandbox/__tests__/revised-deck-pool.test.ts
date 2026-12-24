import { describe, expect, it, vi } from 'vitest'
import type { ViewerSpec } from '../protocol.ts'
import { withPinnedFghPool } from '../../../server/__tests__/_helpers/fgh-pool'

vi.resetModules()
vi.doMock('../../../shared/contract/fgh-decks', async importOriginal => {
  const actual = await importOriginal<typeof import('../../../shared/contract/fgh-decks')>()
  return { ...actual, FGH_DECKS_ENABLED: true, exposedRevisedDeckIds: () => [...actual.baseRevisedDeckIds, ...actual.fghDeckIds] }
})
vi.doMock('../../../shared/cards/catalog', async importOriginal =>
  withPinnedFghPool(await importOriginal<typeof import('../../../shared/cards/catalog')>()))
const { handleLocalSandboxRequest, LocalSandboxCore } = await import('../worker-core.ts')

const DEBUG_VIEWER: ViewerSpec = { visiblePlayerIds: [], mode: 'debug' }

describe('LocalSandboxCore revised decks', () => {
  it('refuses to start a browser game whose decks cannot fill every hand', () => {
    const core = new LocalSandboxCore()
    expect(handleLocalSandboxRequest(core, {
      id: 1, kind: 'init', viewer: DEBUG_VIEWER, config: { cards: [], playerCount: 3, seed: 42, deckIds: ['f'] },
    })).toMatchObject({
      ok: false, code: 'revised_pool_insufficient',
      error: expect.stringMatching(/^Decks F cannot fill 3 hands/),
      shortfall: { playerCount: 3, deckIds: ['F'], needed: { occupation: 21, minor: 21 } },
    })

    const { payload } = core.init({ cards: [], playerCount: 2, seed: 42, deckIds: ['G', 'F'] }, DEBUG_VIEWER)
    expect(payload.state.deckIds).toEqual(['F', 'G'])
  })

  it('counts the selected custom cards toward the pool before starting', () => {
    const custom = {
      cardType: 'occupation' as const,
      cardJson: { id: 'CUSTOM_PoolFiller', name: 'Pool Filler', deck: 'CUSTOM', number: 0, desc: ['Fills the pool'] },
      source: null,
    }
    const core = new LocalSandboxCore()
    expect(handleLocalSandboxRequest(core, {
      id: 1, kind: 'init', viewer: DEBUG_VIEWER, config: { cards: [], playerCount: 2, seed: 42, deckIds: ['G'] },
    })).toMatchObject({ ok: false, code: 'revised_pool_insufficient', shortfall: { needed: { occupation: 14 }, eligible: { occupation: 13 } } })

    expect(handleLocalSandboxRequest(core, {
      id: 2, kind: 'init', viewer: DEBUG_VIEWER, config: {
        cards: [{ ...custom, cardJson: { ...custom.cardJson, players: '3+' } }], playerCount: 2, seed: 42, deckIds: ['G'],
      },
    })).toMatchObject({ ok: false, code: 'revised_pool_insufficient', shortfall: { eligible: { occupation: 13 } } })

    const { payload } = core.init({ cards: [custom], playerCount: 2, seed: 42, deckIds: ['G'] }, DEBUG_VIEWER)
    expect(payload.state.players.flatMap(player => player.occupationHand)).toContain('CUSTOM_PoolFiller')
  })
})
