// @vitest-environment jsdom
import { ActionHookRegistry } from '../../../../shared/actions/hooks'
import { installOfficialCardRegistry } from '../../../../shared/cards/__tests__/card-environment'

installOfficialCardRegistry()


import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { fireEvent, render, screen } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import type { ActionSpace, FutureMeeple, PlayerState, Resource } from '../../../../shared/contract/types'
import { createInitialState } from '../../../../shared/session/state-bootstrap'
import { serializeState } from '../../../../shared/session/serialization'
import { collectScheduledEffectPreviews } from '../../../../shared/actions/scheduled-effect-preview'
import { ActionBoard } from '../ActionBoard'
import { site, sameScenery, type MapPlan } from '../landscape/sites'
import { locationFor, locationFrame } from '../landscape/gathering'
import { placeFor } from '../landscape/places'
import { arrivals, arrivalDuration, entryProgress, materialPiles } from '../landscape/stock'
import guestIcon from '../../common/guest-icon.svg'
import { registerLanguagePack } from '../../../../shared/i18n'
import { createActionSpaces } from '../../../../shared/actions'
import { createMoorActionSpaces } from '../../../../shared/moor/action-spaces'
import { createBaseActionDescriber } from '../../../../shared/actions/base-description'
import { coverActionSpace } from '../../../../shared/cards/action-space-cover'
import {
  loadCardsManifest,
  type CardsManifestPayload,
} from '../../../services/card-meta'
import { cardsManifestFixture } from '../../../__tests__/cards-manifest-fixture'

beforeAll(async () => {
  const manifest: CardsManifestPayload = {
    CUSTOM_ReservedCorral: {
      meta: { id: 'CUSTOM_ReservedCorral', name: 'Reserved Corral', deck: 'A', number: 1, type: 'occupation' },
      module: '',
      reaches: [],
    },
    D023_PioneeringSpirit: {
      meta: { id: 'D023_PioneeringSpirit', name: 'Pioneering Spirit', deck: 'D', number: 23, type: 'minor' },
      module: '',
      reaches: [],
    },
  }
  await loadCardsManifest(cardsManifestFixture(manifest))
})

afterEach(() => {
  vi.unstubAllGlobals()
})


const resources = (): Resource => ({
  wood: 0,
  clay: 0,
  reed: 0,
  stone: 0,
  food: 0,
  grain: 0,
  vegetable: 0,
  sheep: 0,
  boar: 0,
  cattle: 0,
  begging: 0,
})

it('localizes the infirmary restriction in the Chinese action board', () => {
  const player = createPlayer('p1', '玩家 1', 'red')
  const html = renderToStaticMarkup(<ActionBoard locale="zh"
    baseActions={[createAction('moor-infirmary', 'actions.moor-infirmary.name')]}
    roundSlots={[]} currentPlayer={player} players={[player]} futureMeeples={[]}
    canTakeAction={() => true} takeAction={vi.fn()} currentRound={1} devMode={false} />)
  expect(html).toContain('医务室')
  expect(html).toContain('res-icon-food')
  expect(html).not.toContain('Sick workers only')
})

const createPlayer = (id: string, name: string, color: PlayerState['color']): PlayerState => ({
  ...structuredClone(createInitialState(6069).players[0]!), id, name, color,
  resources: resources(), minorHand: [], occupationHand: [], nameIsDefault: false,
})

const createAction = (id: string, nameKey: string): ActionSpace => {
  const state = createInitialState(6069)
  const definition = [...createActionSpaces(), ...createMoorActionSpaces(2)].find(action => action.id === id)
  const action: ActionSpace = definition ?? {
    id, nameKey, descriptionKey: `${nameKey}.desc`, roundAvailable: 1,
    gainPerRound: {}, canBeExecutedByPlayer: () => true, execute: () => ({ type: 'ok' }),
    resources: resources(), takenBy: [],
  }
  return { ...action, baseDescriptionPreview: createBaseActionDescriber({ ...state, actionSpaces: [action] })(action) }
}

const expectActionStyle = (
  html: string,
  actionId: string,
  fragments: string[],
) => {
  const match = html.match(new RegExp(`data-action-id="${actionId}" style="([^"]+)"`))
  expect(match?.[1]).toBeDefined()
  for (const fragment of fragments) {
    expect(match![1]).toContain(fragment)
  }
}

describe('ActionBoard', () => {
  it('settles only new stock and keeps the scenery when goods are taken or restored', () => {
    const box = { left: 0, top: 0, width: 130, height: 108 }
    const forest = (wood: number): MapPlan => ({
      width: 830, height: 795, count: 2, rail: 0, sites: [site('forest', box, 0, { wood })],
    })
    const one = forest(1)
    const four = forest(4)
    expect(sameScenery(one, four)).toBe(true)
    expect(arrivals(undefined, one, 0)).toBeUndefined()
    expect(arrivals(four, one, 2)).toBeUndefined()
    expect(arrivals(one, one, 2)).toBeUndefined()
    const from = arrivals(one, four, 2)!.from.get('forest')!
    expect(entryProgress({ from, age: 0 }, 'wood', 0)).toBe(1)
    expect(entryProgress({ from, age: 0 }, 'wood', 1)).toBe(0)
    expect(entryProgress({ from, age: 0.1 }, 'wood', 1)).toBeGreaterThan(entryProgress({ from, age: 0.1 }, 'wood', 3))
    expect(entryProgress({ from, age: arrivalDuration }, 'wood', 3)).toBe(1)
    expect(entryProgress(undefined, 'wood', 3)).toBe(1)
  })

  it.each(['meadow', 'valley', 'ink'] as const)('keeps mixed material piles separate in %s', (style) => {
    const box = { left: 0, top: 0, width: 140, height: 140 }
    for (const id of ['western-quarry', 'eastern-quarry', 'forest']) {
      const p = site(id, box, id === 'forest' ? 0 : 11, id === 'forest' ? { wood: 7, stone: 1 } : { clay: 2, stone: 5 })
      const piles = materialPiles(p, style)
      expect(piles.map(({ key }) => key)).toEqual([id === 'forest' ? 'wood' : 'clay', 'stone'])
      const [left, right] = piles
      expect(left.x + left.scale * 31).toBeLessThan(right.x - right.scale * 31)
    }
  })

  it.each(['meadow', 'valley', 'ink'] as const)('illustrates matching amounts according to the name of the space in %s', (style) => {
    const box = { left: 0, top: 0, width: 140, height: 110 }
    const places = [
      ['forest', 'wood', 'logs'],
      ['grove', 'wood', 'boards'],
      ['copse', 'wood', 'branches'],
      ['riverbank-forest-56', 'wood', 'raft'],
      ['clay-pit', 'clay', 'bricks'],
      ['hollow', 'clay', 'baskets'],
      ['western-quarry', 'stone', 'rocks'],
      ['eastern-quarry', 'stone', 'blocks'],
    ] as const
    for (const [id, key, cargo] of places) {
      const stock = site(id, box, key === 'stone' ? 11 : 0, { [key]: 3 })
      expect(materialPiles(stock, style)).toMatchObject([{ key, count: 3, cargo }])
      expect(materialPiles(site(id, box), style)).toEqual([])
    }
    for (const season of ['winter', 'spring', 'summer', 'autumn'] as const) {
      const frames = places.map(([id]) => locationFrame(locationFor(id)!, season))
      expect(new Set(frames.map(({ sheet, index }) => sheet + index)).size).toBe(places.length)
    }
    const grove = materialPiles(site('grove-56', box, 0, { wood: 3, clay: 1 }), style)
    expect(grove[0].cargo).toBe('boards')
    expect(grove[1].cargo).toBeUndefined()
    expect(materialPiles(site('fishing', box, 0, { food: 3 }), style)).toEqual([])
    expect(materialPiles(site('traveling-players-56', box, 0, { food: 3 }), style)).toMatchObject([{ key: 'food', count: 3 }])
  })

  it('shares the scene only for player-count variants with the same title', () => {
    for (const id of ['grove', 'copse', 'hollow']) {
      expect(locationFor(id + '-56')).toBe(id)
    }
    expect(locationFor('hollow-4')).toBe('hollow')
    expect(locationFor('')).toBeUndefined()
    expect(locationFor('lessons')).toBeUndefined()
  })

  it('gives the side board, trade counter and individual lessons distinct scenes', () => {
    const ids = [
      'resource-market-56', 'resource-trade-6', 'resource-market', 'resource-market-4',
      'lessons-56-2f', 'lessons-56-variable', 'improvement-6', 'modest-wish-children-56',
      'farm-expansion', 'animal-market-56', 'corral-6', 'side-job-6',
      'pig-market', 'farmland', 'house-redevelopment', 'traveling-players-56',
    ]
    const frames = ids.map(id => placeFor(id)?.frame)
    expect(frames).not.toContain(undefined)
    expect(new Set(frames).size).toBe(ids.length)
    expect(placeFor('lessons-3')).toEqual(placeFor('lessons-56-2f'))
    expect(placeFor('lessons-4')).toEqual(placeFor('lessons-56-variable'))
    expect(placeFor('lessons')).toBeUndefined()
    expect(placeFor('')).toBeUndefined()
  })

  it('keeps the stock of an unrevealed round out of the landscape', () => {
    const box = { left: 0, top: 0, width: 140, height: 140 }
    const hidden = site('', box, 4, { sheep: 2 })
    expect(hidden.stock).toEqual({})
    const plan: MapPlan = { width: 830, height: 795, count: 2, rail: 0, sites: [hidden] }
    const open = { ...plan, sites: [site('sheep-market', box, 4, { sheep: 2 })] }
    expect(sameScenery(plan, open)).toBe(false)
    expect(arrivals(plan, open, 0)?.from.get('sheep-market')).toEqual({})
    expect(arrivals(open, plan, 0)).toBeUndefined()
  })

  it.each([
    ['winter', 1, 'frozen'], ['winter', 11, 'frozen'], ['winter', 12, 'ice-hole'], ['winter', 14, 'ice-hole'],
    ['spring', 2, null], ['summer', 8, null], ['autumn', 11, null], [undefined, 1, null],
  ] as const)('shows the fishing surface for %s in round %i independently of the active player', (season, currentRound, surface) => {
    const owner = createPlayer('p1', 'Alice', 'red')
    const container = document.createElement('div')
    container.innerHTML = renderToStaticMarkup(<ActionBoard locale="en" season={season} currentRound={currentRound}
      baseActions={[createAction('fishing', 'actions.fishing.name')]} roundSlots={[]}
      currentPlayer={owner} players={[owner]} futureMeeples={[]}
      canTakeAction={() => false} takeAction={vi.fn()} devMode={false} />)
    const site = container.querySelector('[data-action-id="fishing"]')!
    expect(site.getAttribute('data-fishing')).toBe(surface)
    expect(site.querySelector('button')).toBeDisabled()
    expect(container.querySelector('.board-landscape')?.getAttribute('data-season')).toBe(season ?? null)
  })

  it.each(['en', 'zh'] as const)('keeps action symbols on the board in %s', locale => {
    const state = createInitialState(6069)
    const describe = createBaseActionDescriber(state)
    const actions = state.actionSpaces.map(space => ({ ...space, baseDescriptionPreview: describe(space) }))
    const container = document.createElement('div')
    container.innerHTML = renderToStaticMarkup(<ActionBoard locale={locale}
      baseActions={actions.filter(space => !state.roundActionOrder.includes(space.id))}
      roundSlots={state.roundActionOrder.map((id, index) => ({ round: index + 1, action: actions.find(space => space.id === id) }))}
      currentPlayer={state.players[0]!} players={state.players} futureMeeples={[]}
      canTakeAction={() => true} takeAction={vi.fn()} currentRound={14} devMode={false} />)
    for (const [id, icons] of [
      ['farmland', ['field']],
      ['meeting-place', ['first', 'minor']],
      ['lessons', ['occupation']],
      ['farm-expansion', ['room-wood', 'room-clay', 'room-stone', 'barn']],
      ['fencing', ['fence-icon']],
      ['grain-utilization', ['sow', 'bread']],
      ['major-improvement', ['major', 'minor']],
      ['cultivation', ['field', 'sow']],
      ['wish-children', ['child', 'minor']],
      ['urgent-wish-children', ['child-free']],
      ['house-redevelopment', ['upgrade', 'major', 'minor']],
      ['farm-redevelopment', ['upgrade', 'fence-icon']],
    ] as const) {
      const description = container.querySelector(`[data-action-id="${id}"] .action-desc`)
      expect(description, id).not.toBeNull()
      for (const icon of icons) expect(description?.querySelector(`.res-icon-${icon}`), `${id}: ${icon}`).not.toBeNull()
    }
  })

  it('marks a space covered by a mill and shows its changed action', () => {
    vi.stubGlobal('ResizeObserver', class {
      observe() {}
      disconnect() {}
    })
    const owner = createPlayer('p1', 'Ann', 'blue')
    const covered = { forest: 'Major_Irrigation_WoodMill', 'day-laborer': 'Major_Irrigation_CommonMill', fishing: 'Major_Irrigation_BrineMill' }
    owner.mills = Object.values(covered).map((cardId, row) => ({ cardId, row, col: 4 }))
    const state = createInitialState(6069, { enableIrrigation: true })
    for (const [id, cardId] of Object.entries(covered)) coverActionSpace(state.actionSpaces.find(space => space.id === id)!, cardId)
    state.actionSpaces.find(({ id }) => id === 'day-laborer')!.resources.food = 4
    const describe = createBaseActionDescriber(state)
    const { container } = render(<ActionBoard locale="en"
      baseActions={state.actionSpaces.map(space => ({ ...space, baseDescriptionPreview: describe(space) }))}
      roundSlots={[]} currentPlayer={owner} players={[owner]} futureMeeples={[]}
      canTakeAction={() => true} takeAction={vi.fn()} currentRound={1} devMode={false} />)
    const at = (id: string) => container.querySelector(`[data-action-id="${id}"]`)!
    const marker = screen.getByRole('img', { name: 'Wood Mill (Ann)' })
    expect(at('forest').contains(marker)).toBe(true)
    expect(marker.getAttribute('data-player-color')).toBe('blue')
    expect(at('clay-pit').querySelector('.action-space-mill')).toBeNull()
    expect(at('forest').querySelector('.action-desc .gain-res-icon.res-icon-wood')).not.toBeNull()
    expect(at('forest').querySelector('.action-desc .res-icon-boar')).not.toBeNull()
    expect(at('fishing').querySelector('.action-desc .res-icon-canal')).not.toBeNull()
    expect(at('day-laborer').querySelector('.action-desc')?.textContent).toBe('2')
    expect(at('day-laborer').querySelector('.resource-holder')?.getAttribute('data-n')).toBe('4')
    fireEvent.mouseEnter(at('forest'))
    expect(document.querySelector('.round-action-tooltip')?.textContent).toContain('Wood Mill (Ann)Take the wood here and get 1 wild boar.')
  })

  it.each([['en', 'needs a cooking improvement'], ['zh', '需要带烹饪符号的改良']] as const)(
    'says in the %s tooltip of Fruit Utilization what pressing needs', (locale, rule) => {
      vi.stubGlobal('ResizeObserver', class {
        observe() {}
        disconnect() {}
      })
      const player = createPlayer('p1', 'Ann', 'blue')
      const state = createInitialState(6069, { enableIrrigation: true })
      const describe = createBaseActionDescriber(state)
      const { container } = render(<ActionBoard locale={locale}
        baseActions={state.actionSpaces.map(space => ({ ...space, baseDescriptionPreview: describe(space) }))}
        roundSlots={[]} currentPlayer={player} players={[player]} futureMeeples={[]}
        canTakeAction={() => true} takeAction={vi.fn()} currentRound={1} devMode={false} />)
      fireEvent.mouseEnter(container.querySelector('[data-action-id="fruit-utilization"]')!)
      expect(document.querySelector('.round-action-tooltip .action-rules')?.textContent).toContain(rule)
    })

  it('uses the supplied rule quantities for action icons instead of a separate cost table', () => {
    const state = createInitialState(6069)
    const action = {
      ...createAction('lessons', 'actions.lessons.name'),
      baseDescriptionPreview: {
        kind: 'action', labelKey: 'actions.lessons.name',
        effectPreview: { kind: 'occupationFees', food: [0, 4, 7] },
      },
    } satisfies ActionSpace
    const container = document.createElement('div')
    container.innerHTML = renderToStaticMarkup(<ActionBoard locale="en" baseActions={[action]} roundSlots={[]}
      currentPlayer={state.players[0]!} players={state.players} futureMeeples={[]}
      canTakeAction={() => true} takeAction={vi.fn()} currentRound={1} devMode={false} />)
    const description = container.querySelector('[data-action-id="lessons"] .action-desc')!
    expect(description.querySelector('.res-icon-occupation')).not.toBeNull()
    expect([...description.querySelectorAll('[data-resource="food"]')].map(node => node.getAttribute('data-amount'))).toEqual(['4', '7'])
  })

  it('labels each recorded stable reservation by its actual source', () => {
    const owner = createPlayer('p1', 'Alice', 'red')
    const html = renderToStaticMarkup(<ActionBoard locale="en"
      baseActions={[createAction('forest', 'actions.forest.name')]} roundSlots={[]}
      currentPlayer={owner} players={[owner]} futureMeeples={[]}
      actionSpaceReservations={new Map([['forest', [
        { ...owner, sourceCardId: 'CUSTOM_ReservedCorral' },
        { ...owner, sourceCardId: 'D023_PioneeringSpirit' },
      ]]])}
      canTakeAction={() => true} takeAction={vi.fn()} currentRound={1} devMode={false} />)
    expect(html.match(/class="lazybones-stable-marker"/g)).toHaveLength(2)
    expect(html).toContain('title="Alice: Reserved Corral"')
    expect(html).toContain('title="Alice: Pioneering Spirit"')
  })

  it('localizes raw owner names in card actions, exclusive markers, and future resource labels', () => {
    const first = createPlayer('p1', 'Player 1', 'red')
    const second = createPlayer('p2', 'Player 2', 'blue')
    first.nameIsDefault = true
    second.nameIsDefault = true
    second.minorPlayed = ['D023_PioneeringSpirit']
    const action = {
      ...createAction('sheep-market', 'actions.sheep-market.name'),
      exclusiveUse: { playerId: 'p1', sourceCardId: 'B023_FinalScenario', untilRound: 14 },
    }
    const effects = [first, second].flatMap(player => collectScheduledEffectPreviews({ ...createInitialState(6069), futureMeeples: [{ id: 'fm', cardId: 'A074_StableTree', playerId: 'p2', round: 3, actionId: 'sheep-market', resources: { wood: 1 } }] }, player, new ActionHookRegistry()).map(effect => ({ ...effect, playerId: player.id })))
    const html = renderToStaticMarkup(
      <ActionBoard locale="zh"
        scheduledEffects={effects}
        baseActions={[createAction('D023_PioneeringSpirit', 'cards.D023_PioneeringSpirit.name')]}
        roundSlots={[{ round: 3, action }]}
        currentPlayer={first} players={[first, second]}
        futureMeeples={[{ id: 'fm', cardId: 'A074_StableTree', playerId: 'p2', round: 3,
          actionId: 'sheep-market', resources: { wood: 1 } }]}
        canTakeAction={() => true} takeAction={vi.fn()} currentRound={3} devMode={false} />,
    )
    expect(html).toContain('title="玩家 2"')
    expect(html).toMatch(/action-exclusive-use[^>]*>玩家 1</)
    expect(html).toMatch(/player-action-card-owner[^>]*>玩家 2</)
    expect(html).not.toContain('Player 1')
    expect(html).not.toContain('Player 2')
  })

  it('renders non-card dynamic action spaces as clickable action buttons', () => {
    vi.stubGlobal('ResizeObserver', class {
      observe() {}
      disconnect() {}
    })
    const playerA = createPlayer('p1', 'PlayerA', 'red')
    const takeAction = vi.fn()

    const { container } = render(
      <ActionBoard
        locale="en"
        baseActions={[createAction('custom-dynamic-space', 'actions.moor-infirmary.name')]}
        roundSlots={[]}
        currentPlayer={playerA}
        players={[playerA]}
        futureMeeples={[]}
        canTakeAction={() => true}
        takeAction={takeAction}
        currentRound={1}
        devMode={false}
      />,
    )

    const holder = container.querySelector('[data-action-id="custom-dynamic-space"]')
    expect(holder).not.toBeNull()
    expect(holder?.className).not.toContain('action-card-holder')
    expect(holder?.querySelector('.player-action-space-card')).not.toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Infirmary/ }))
    expect(takeAction).toHaveBeenCalledWith(expect.objectContaining({ id: 'custom-dynamic-space' }))
  })

  it('places the Farmers of the Moor board left of the main board', () => {
    vi.stubGlobal('ResizeObserver', class {
      observe() {}
      disconnect() {}
    })
    const playerA = createPlayer('p1', 'PlayerA', 'red')
    const takeAction = vi.fn()
    const renderBoard = (baseActions: ActionSpace[]) => renderToStaticMarkup(<ActionBoard locale="en"
      baseActions={baseActions} roundSlots={[]} currentPlayer={playerA} players={[playerA]} futureMeeples={[]}
      canTakeAction={() => true} takeAction={takeAction} currentRound={1} devMode={false} />)

    const withMoor = renderBoard([
      createAction('farm-expansion', 'actions.farm-expansion.name'),
      createAction('moor-infirmary', 'actions.moor-infirmary.name'),
      createAction('moor-resource-market-12', 'actions.moor-resource-market-12.name'),
    ])
    expect(withMoor).toContain('class="action-board-rail"')
    expect(withMoor).toContain('width:966px')
    expect(withMoor).not.toContain('player-action-cards-row')
    expectActionStyle(withMoor, 'moor-infirmary', ['top:18px', 'left:11px', 'height:160px'])
    expectActionStyle(withMoor, 'moor-resource-market-12', ['top:196px', 'left:11px'])
    expectActionStyle(withMoor, 'farm-expansion', ['left:166px'])

    const withoutMoor = renderBoard([createAction('farm-expansion', 'actions.farm-expansion.name')])
    expect(withoutMoor).not.toContain('class="action-board-rail"')
    expect(withoutMoor).toContain('width:830px')
    expectActionStyle(withoutMoor, 'farm-expansion', ['left:30px'])
  })

  it.each([
    ['one player', 1, [], 966, { 'fruit-seeds': ['top:133px', 'left:11px'], irrigation: ['top:280px', 'left:11px'],
      'fruit-utilization': ['top:536px', 'left:11px'], 'farm-expansion': ['left:166px'] }],
    ['three players', 3, ['grove'], 1136, { grove: ['left:54px'], irrigation: ['top:280px', 'left:181px'], 'farm-expansion': ['left:336px'] }],
    ['five players', 5, ['copse-56', 'trenching'], 1326, { 'copse-56': ['left:256px'], irrigation: ['top:280px', 'left:371px'],
      trenching: ['top:426px', 'left:371px'], 'fruit-utilization': ['top:536px', 'left:371px'], 'farm-expansion': ['left:526px'] }],
    ['three players with the Moor board', 3, ['grove', 'moor-infirmary'], 1272, { grove: ['left:54px'],
      'moor-infirmary': ['top:18px', 'left:181px', 'height:598px'], 'fruit-seeds': ['top:133px', 'left:317px'], 'farm-expansion': ['left:472px'] }],
  ] as const)('places the Irrigation board between the extension and the main board for %s', (_name, playerCount, spaces, width, expected) => {
    const players = Array.from({ length: playerCount }, (_, index) => createPlayer(`p${index + 1}`, `Player${index + 1}`, 'red'))
    const html = renderToStaticMarkup(<ActionBoard locale="en"
      baseActions={['farm-expansion', ...spaces, 'irrigation', 'fruit-seeds', 'fruit-utilization'].map(id => createAction(id, `actions.${id}.name`))}
      roundSlots={[]} currentPlayer={players[0]!} players={players} futureMeeples={[]}
      canTakeAction={() => true} takeAction={vi.fn()} currentRound={1} devMode={false} />)
    expect(html).toContain(`width:${width}px`)
    for (const [spaceId, styles] of Object.entries(expected)) expectActionStyle(html, spaceId, [...styles])
  })

  it('renders non-card dynamic resource market with resource icons', () => {
    vi.stubGlobal('ResizeObserver', class {
      observe() {}
      disconnect() {}
    })
    const playerA = createPlayer('p1', 'PlayerA', 'red')

    const { container } = render(
      <ActionBoard
        locale="en"
        baseActions={[createAction('moor-resource-market-12', 'actions.moor-resource-market-12.name')]}
        roundSlots={[]}
        currentPlayer={playerA}
        players={[playerA]}
        futureMeeples={[]}
        canTakeAction={() => true}
        takeAction={vi.fn()}
        currentRound={1}
        devMode={false}
      />,
    )

    const holder = container.querySelector('[data-action-id="moor-resource-market-12"]')
    expect(holder?.querySelector('.res-icon-food')).not.toBeNull()
    expect(holder?.querySelector('.res-icon-stone')).not.toBeNull()
  })

  it('renders card dynamic action spaces with action ids for the playtest harness', () => {
    vi.stubGlobal('ResizeObserver', class {
      observe() {}
      disconnect() {}
    })
    const playerA = createPlayer('p1', 'PlayerA', 'red')
    const takeAction = vi.fn()

    const { container } = render(
      <ActionBoard
        locale="en"
        baseActions={[createAction('D023_PioneeringSpirit', 'cards.D023_PioneeringSpirit.name')]}
        roundSlots={[]}
        currentPlayer={playerA}
        players={[playerA]}
        futureMeeples={[]}
        canTakeAction={() => true}
        takeAction={takeAction}
        currentRound={1}
        devMode={false}
      />,
    )

    const holder = container.querySelector('[data-action-id="D023_PioneeringSpirit"]')
    expect(holder?.querySelector('.player-card:not(.unselectable)')).not.toBeNull()
    fireEvent.click(holder!.querySelector('.player-card')!)
    expect(takeAction).toHaveBeenCalledWith(expect.objectContaining({ id: 'D023_PioneeringSpirit' }))
  })

  it('renders a hosted space on its host card and places on the distinct space ID', () => {
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
    const owner = createPlayer('p1', 'Alice', 'red')
    const id = 'TestRegistration:D023_PioneeringSpirit'
    const space = { ...createAction(id, 'cards.D023_PioneeringSpirit.name'), hostCardId: 'D023_PioneeringSpirit', ownerId: owner.id }
    const takeAction = vi.fn()
    const { container } = render(<ActionBoard locale="en" baseActions={[space]} roundSlots={[]}
      currentPlayer={owner} players={[owner]} futureMeeples={[]} canTakeAction={() => true}
      takeAction={takeAction} currentRound={1} devMode={false} />)
    const holder = container.querySelector(`[data-action-id="${id}"]`)!
    expect(holder.querySelector('.player-action-card-owner')?.textContent).toBe('Alice')
    fireEvent.click(holder.querySelector('.player-card')!)
    expect(takeAction).toHaveBeenCalledWith(space)
  })

  it('uses the canonical name in a card action without loaded metadata', () => {
    const player = createPlayer('p1', 'PlayerA', 'red')
    const html = renderToStaticMarkup(
      <ActionBoard
        locale="zh"
        baseActions={[createAction('A039_Chapel', 'cards.A039_Chapel.name')]}
        roundSlots={[]}
        currentPlayer={player}
        players={[player]}
        futureMeeples={[]}
        canTakeAction={() => true}
        takeAction={vi.fn()}
        currentRound={1}
        devMode={false}
      />,
    )
    expect(html).toContain('>礼拜堂</h4>')
    expect(html).not.toContain('>教堂</h4>')
  })

  it('renders owner-labeled action-space resource attachments from projected display data', () => {
    const playerA = createPlayer('p1', 'PlayerA', 'red')
    const playerB = createPlayer('p2', 'PlayerB', 'blue')
    const playerC = createPlayer('p3', 'PlayerC', 'yellow')
    const playerD = createPlayer('p4', 'PlayerD', 'black')
    const playerE = createPlayer('p5', 'PlayerE', 'green')
    const actionSpaceAttachments = new Map([
      ['copse-56', [
        { id: 'p1', name: 'PlayerA', color: 'red' as const, resource: 'stone' as const, amount: 1 },
        { id: 'p1', name: 'PlayerA', color: 'red' as const, resource: 'food' as const, amount: 1 },
      ]],
    ])

    const html = renderToStaticMarkup(
      <ActionBoard
        locale="en"
        baseActions={[createAction('copse-56', 'actions.copse-56.name')]}
        roundSlots={[]}
        currentPlayer={playerA}
        players={[playerA, playerB, playerC, playerD, playerE]}
        futureMeeples={[]}
        canTakeAction={() => true}
        takeAction={() => {}}
        currentRound={1}
        devMode={false}
        actionSpaceAttachments={actionSpaceAttachments}
      />,
    )

    expect(html).toContain('action-space-attachments')
    expect(html).toContain('res-icon-stone')
    expect(html).toContain('res-icon-food')
    expect(html).toContain('PlayerA: Stone')
    expect(html).toContain('PlayerA: Food')
  })

  it('renders board markers between two action spaces and on harvest symbols', () => {
    const owner = createPlayer('p1', 'Alice', 'red')
    const other = createPlayer('p2', 'Bob', 'blue')
    const container = document.createElement('div')
    container.innerHTML = renderToStaticMarkup(<ActionBoard locale="en"
      baseActions={[createAction('fishing', 'actions.fishing.name'), createAction('reed-bank', 'actions.reed-bank.name')]} roundSlots={[]}
      currentPlayer={owner} players={[owner, other]} futureMeeples={[]}
      boardMarkers={[
        { ...owner, sourceCardId: 'H042_BeachHuts', anchor: { kind: 'betweenSpaces', spaceIds: ['fishing', 'reed-bank'] }, resources: { stable: 3 } },
        { ...owner, sourceCardId: 'H082_WorkOnDemand', anchor: { kind: 'harvest', round: 9 }, resources: { clay: 1 } },
        { ...other, sourceCardId: 'OtherCard', anchor: { kind: 'harvest', round: 9 }, resources: { wood: 1 } },
        { ...other, sourceCardId: 'OtherCard', anchor: { kind: 'betweenSpaces', spaceIds: ['fishing', 'missing-space'] }, resources: { wood: 1 } },
      ]}
      canTakeAction={() => true} takeAction={vi.fn()} currentRound={1} devMode={false} />)
    expect([...container.querySelectorAll('[data-board-marker]')].map(node => node.getAttribute('data-board-marker')))
      .toEqual(['between-fishing-reed-bank', 'harvest-9'])
    const stables = container.querySelector('[data-source-card="H042_BeachHuts"]')!
    expect(stables.getAttribute('aria-label')).toMatch(/^Alice: Beach Huts \(3 Stable\)$/)
    expect(stables.querySelector('.res-icon-barn')).not.toBeNull()
    expect(container.querySelectorAll('[data-board-marker="harvest-9"] .board-marker')).toHaveLength(2)
    expect(container.querySelector('[data-source-card="H082_WorkOnDemand"] .res-icon-clay')).not.toBeNull()
  })

  it('marks highlighted action spaces', () => {
    const playerA = createPlayer('p1', 'PlayerA', 'red')
    const playerB = createPlayer('p2', 'PlayerB', 'blue')

    const html = renderToStaticMarkup(
      <ActionBoard
        locale="en"
        baseActions={[createAction('forest', 'actions.forest.name')]}
        roundSlots={[]}
        currentPlayer={playerA}
        players={[playerA, playerB]}
        futureMeeples={[]}
        canTakeAction={() => true}
        takeAction={() => {}}
        currentRound={1}
        devMode={false}
        highlightedActionIds={new Set(['forest'])}
      />,
    )

    expect(html).toMatch(/action-card-holder[^"]*\bevent-highlight\b[^"]*" data-action-id="forest"/)
  })

  it('shows the physical left action name in action hover tooltips', () => {
    const playerA = createPlayer('p1', 'PlayerA', 'red')
    const playerB = createPlayer('p2', 'PlayerB', 'blue')
    vi.stubGlobal('ResizeObserver', class {
      observe() {}
      disconnect() {}
    })
    const { container } = render(
      <ActionBoard
        locale="en"
        baseActions={[
          createAction('grain-seeds', 'actions.grain-seeds.name'),
          createAction('forest', 'actions.forest.name'),
        ]}
        roundSlots={[]}
        currentPlayer={playerA}
        players={[playerA, playerB]}
        futureMeeples={[]}
        canTakeAction={() => true}
        takeAction={() => {}}
        currentRound={1}
        devMode={false}
        leftActionNames={new Map([['forest', 'Grain Seeds']])}
      />,
    )

    const forest = container.querySelector('[data-action-id="forest"]')
    expect(forest).not.toBeNull()
    fireEvent.mouseEnter(forest!)

    expect(screen.getByText('Left: Grain Seeds')).toBeTruthy()
  })

  it('renders accumulation tooltip contents with valid block markup', () => {
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const player = createPlayer('p1', 'PlayerA', 'red')
      const action = { ...createAction('test-accumulation', 'actions.forest.name'), gainPerRound: { wood: 1 } }
      const { container } = render(<ActionBoard locale="en" baseActions={[action]} roundSlots={[]}
        currentPlayer={player} players={[player]} futureMeeples={[]} canTakeAction={() => true}
        takeAction={() => {}} currentRound={1} devMode={false} />)
      const holder = container.querySelector('[data-action-id="test-accumulation"]')
      if (!holder) throw new Error('Expected accumulation action')
      fireEvent.mouseEnter(holder)
      const gains = container.querySelector('.round-action-tooltip .gain-display')
      expect(gains).toBeVisible()
      expect(gains).toHaveTextContent('1')
      expect(gains?.closest('p')).toBeNull()
      expect(error).not.toHaveBeenCalled()
    } finally { error.mockRestore() }
  })

  it('adds player-count-specific board classes', () => {
    const playerA = createPlayer('p1', 'PlayerA', 'red')
    const playerB = createPlayer('p2', 'PlayerB', 'blue')
    const playerC = createPlayer('p3', 'PlayerC', 'yellow')
    const playerD = createPlayer('p4', 'PlayerD', 'black')
    const playerE = createPlayer('p5', 'PlayerE', 'green')
    const playerF = createPlayer('p6', 'PlayerF', 'purple')

    const html2p = renderToStaticMarkup(
      <ActionBoard
        locale="en"
        baseActions={[]}
        roundSlots={[]}
        currentPlayer={playerA}
        players={[playerA, playerB]}
        futureMeeples={[]}
        canTakeAction={() => true}
        takeAction={() => {}}
        currentRound={1}
        devMode={false}
      />,
    )
    expect(html2p).toContain('class="action-board action-board--2p"')

    const html3p = renderToStaticMarkup(
      <ActionBoard
        locale="en"
        baseActions={[]}
        roundSlots={[]}
        currentPlayer={playerA}
        players={[playerA, playerB, playerC]}
        futureMeeples={[]}
        canTakeAction={() => true}
        takeAction={() => {}}
        currentRound={1}
        devMode={false}
      />,
    )
    expect(html3p).toContain('class="action-board action-board--3p"')

    const html4p = renderToStaticMarkup(
      <ActionBoard
        locale="en"
        baseActions={[]}
        roundSlots={[]}
        currentPlayer={playerA}
        players={[playerA, playerB, playerC, playerD]}
        futureMeeples={[]}
        canTakeAction={() => true}
        takeAction={() => {}}
        currentRound={1}
        devMode={false}
      />,
    )
    expect(html4p).toContain('class="action-board action-board--4p"')

    const html5p = renderToStaticMarkup(
      <ActionBoard
        locale="en"
        baseActions={[]}
        roundSlots={[]}
        currentPlayer={playerA}
        players={[playerA, playerB, playerC, playerD, playerE]}
        futureMeeples={[]}
        canTakeAction={() => true}
        takeAction={() => {}}
        currentRound={1}
        devMode={false}
      />,
    )
    expect(html5p).toContain('class="action-board action-board--5p"')

    const html6p = renderToStaticMarkup(
      <ActionBoard
        locale="en"
        baseActions={[]}
        roundSlots={[]}
        currentPlayer={playerA}
        players={[playerA, playerB, playerC, playerD, playerE, playerF]}
        futureMeeples={[]}
        canTakeAction={() => true}
        takeAction={() => {}}
        currentRound={1}
        devMode={false}
      />,
    )
    expect(html6p).toContain('class="action-board action-board--6p"')
  })

  it('uses 3p and 4p side-space positions', () => {
    const playerA = createPlayer('p1', 'PlayerA', 'red')
    const playerB = createPlayer('p2', 'PlayerB', 'blue')
    const playerC = createPlayer('p3', 'PlayerC', 'yellow')
    const playerD = createPlayer('p4', 'PlayerD', 'black')

    const html3p = renderToStaticMarkup(
      <ActionBoard
        locale="en"
        baseActions={[createAction('resource-market', 'actions.resource-market.name')]}
        roundSlots={[]}
        currentPlayer={playerA}
        players={[playerA, playerB, playerC]}
        futureMeeples={[]}
        canTakeAction={() => true}
        takeAction={() => {}}
        currentRound={1}
        devMode={false}
      />,
    )
    expect(html3p).toContain('top:255px')

    const html4p = renderToStaticMarkup(
      <ActionBoard
        locale="en"
        baseActions={[createAction('grove', 'actions.grove.name')]}
        roundSlots={[]}
        currentPlayer={playerA}
        players={[playerA, playerB, playerC, playerD]}
        futureMeeples={[]}
        canTakeAction={() => true}
        takeAction={() => {}}
        currentRound={1}
        devMode={false}
      />,
    )
    expect(html4p).toContain('top:138px')
  })

  it('uses central-only 2p board geometry', () => {
    const playerA = createPlayer('p1', 'PlayerA', 'red')
    const playerB = createPlayer('p2', 'PlayerB', 'blue')

    const html2p = renderToStaticMarkup(
      <ActionBoard
        locale="en"
        baseActions={[createAction('meeting-place', 'actions.meeting-place.name')]}
        roundSlots={[]}
        currentPlayer={playerA}
        players={[playerA, playerB]}
        futureMeeples={[]}
        canTakeAction={() => true}
        takeAction={() => {}}
        currentRound={1}
        devMode={false}
      />,
    )
    expect(html2p).toContain('width:830px')
    expect(html2p).toContain('left:31px')
  })

  it.each([
    ['grain-utilization', 'en', 'Rules', 'The Start Player Marker moves immediately'],
    ['test-supplemental-rules', 'zh', '规则补充', '起始玩家标记会立即转移'],
  ] as const)('renders supplemental rules in the %s tooltip', (id, locale, label, rules) => {
    vi.stubGlobal('ResizeObserver', class {
      observe() {}
      disconnect() {}
    })
    const playerA = createPlayer('p1', 'PlayerA', 'red')
    const action = {
      ...createAction(id, 'actions.meeting-place.name'),
      descriptionKey: 'actions.meeting-place.description',
      rulesKey: 'actions.meeting-place.rules',
    }
    const sprite = id === 'grain-utilization'

    const { container } = render(
      <ActionBoard
        locale={locale}
        baseActions={sprite ? [] : [action]}
        roundSlots={sprite ? [{ round: 1, action }] : []}
        currentPlayer={playerA}
        players={[playerA]}
        futureMeeples={[]}
        canTakeAction={() => true}
        takeAction={() => {}}
        currentRound={1}
        devMode={false}
      />,
    )

    const holder = container.querySelector(`[data-action-id="${id}"]`)!
    fireEvent.mouseEnter(holder)
    expect(screen.getByText(label)).toBeInTheDocument()
    expect(screen.getByText(new RegExp(rules)).closest('.action-rules')).not.toBeNull()

    fireEvent.mouseLeave(holder)
    fireEvent.focus(holder.querySelector('button')!)
    expect(screen.getByText(new RegExp(rules)).closest('.action-rules')).not.toBeNull()
  })

  it('renders 3p resource market and lessons-3 with icon descs', () => {
    const playerA = createPlayer('p1', 'PlayerA', 'red')
    const playerB = createPlayer('p2', 'PlayerB', 'blue')
    const playerC = createPlayer('p3', 'PlayerC', 'yellow')

    const html = renderToStaticMarkup(
      <ActionBoard
        locale="zh"
        baseActions={[
          createAction('resource-market', 'actions.resource-market.name'),
          createAction('lessons-3', 'actions.lessons-3.name'),
        ]}
        roundSlots={[]}
        currentPlayer={playerA}
        players={[playerA, playerB, playerC]}
        futureMeeples={[]}
        canTakeAction={() => true}
        takeAction={() => {}}
        currentRound={1}
        devMode={false}
      />,
    )

    expect(html).not.toContain('action-desc--plain')
    expect(html).toContain('res-icon-food')
    expect(html).toContain('职业')
    expect(html).toContain('res-icon-reed')
    expect(html).toContain('res-icon-stone')
  })

  it('does not render C022_BasketChair as an action-board space even when it is in minorPlayed', () => {
    const playerA = createPlayer('p1', 'PlayerA', 'red')
    const playerB = createPlayer('p2', 'PlayerB', 'blue')
    playerA.minorPlayed = ['C022_BasketChair']

    const html = renderToStaticMarkup(
      <ActionBoard
        locale="en"
        baseActions={[]}
        roundSlots={[]}
        currentPlayer={playerA}
        players={[playerA, playerB]}
        futureMeeples={[]}
        canTakeAction={() => true}
        takeAction={() => {}}
        currentRound={1}
        devMode={false}
      />,
    )

    expect(html).not.toContain('data-id="C022_BasketChair"')
  })

  it('shows owner name when hovering future meeple resources', () => {
    const playerA = createPlayer('p1', 'PlayerA', 'red')
    const playerB = createPlayer('p2', 'PlayerB', 'blue')
    const sheepMarket = createAction('sheep-market', 'actions.sheep-market.name')
    const futureMeeples: FutureMeeple[] = [
      {
        id: 'fm-1',
        cardId: 'A074_StableTree',
        playerId: 'p1',
        round: 3,
        actionId: 'sheep-market',
        resources: { wood: 1 },
      },
    ]

    const html = renderToStaticMarkup(
      <ActionBoard
        locale="en"
        baseActions={[]}
        roundSlots={[{ round: 3, action: sheepMarket }]}
        currentPlayer={playerA}
        players={[playerA, playerB]}
        futureMeeples={futureMeeples}
        scheduledEffects={[playerA, playerB].flatMap(player => collectScheduledEffectPreviews({ ...createInitialState(6069), futureMeeples }, player, new ActionHookRegistry()).map(effect => ({ ...effect, playerId: player.id })))}
        canTakeAction={() => true}
        takeAction={() => {}}
        currentRound={3}
        devMode={false}
      />,
    )

    expect(html).toContain('title="PlayerA"')
    expect(html).toContain('data-owner-player="p1"')
  })

  it('renders future meeple resources separately from accumulated resources', () => {
    const playerA = createPlayer('p1', 'PlayerA', 'red')
    const playerB = createPlayer('p2', 'PlayerB', 'blue')
    const sheepMarket = createAction('sheep-market', 'actions.sheep-market.name')
    sheepMarket.resources.stone = 1
    const futureMeeples: FutureMeeple[] = [
      {
        id: 'fm-1',
        cardId: 'PR08',
        playerId: 'p2',
        round: 3,
        actionId: 'sheep-market',
        resources: { stone: 1 },
      },
    ]
    vi.stubGlobal('ResizeObserver', class {
      observe() {}
      disconnect() {}
    })

    const { container } = render(
      <ActionBoard
        locale="en"
        baseActions={[]}
        roundSlots={[{ round: 3, action: sheepMarket }]}
        currentPlayer={playerA}
        players={[playerA, playerB]}
        futureMeeples={futureMeeples}
        scheduledEffects={[playerA, playerB].flatMap(player => collectScheduledEffectPreviews({ ...createInitialState(6069), futureMeeples }, player, new ActionHookRegistry()).map(effect => ({ ...effect, playerId: player.id })))}
        canTakeAction={() => true}
        takeAction={() => {}}
        currentRound={3}
        devMode={false}
      />,
    )

    const holder = container.querySelector('[data-action-id="sheep-market"]')
    expect(holder?.querySelector('.resource-holder [data-owner-player]')).toBeNull()
    expect(holder?.querySelector('.future-meeple-holder [data-owner-player="p2"]')).not.toBeNull()
    expect(holder?.querySelector('.future-meeple-holder')).not.toBe(holder?.querySelector('.resource-holder'))
  })

  it('gives each kind of good on a space its own pile and count', () => {
    const player = createPlayer('p1', 'PlayerA', 'red')
    const quarry = createAction('western-quarry', 'actions.western-quarry.name')
    quarry.resources.clay = 1
    quarry.resources.stone = 2
    const forest = createAction('forest', 'actions.forest.name')
    forest.resources.wood = 3
    vi.stubGlobal('ResizeObserver', class {
      observe() {}
      disconnect() {}
    })

    const { container } = render(
      <ActionBoard locale="en" baseActions={[forest]} roundSlots={[{ round: 5, action: quarry }]}
        currentPlayer={player} players={[player]} futureMeeples={[]}
        canTakeAction={() => true} takeAction={() => {}} currentRound={5} devMode={false} />,
    )

    const mixed = container.querySelector('[data-action-id="western-quarry"]')!
    const piles = [...mixed.querySelectorAll('.resource-holder-group > .resource-holder')]
    expect(piles.map((pile) => [pile.getAttribute('data-resource'), pile.getAttribute('data-n')]))
      .toEqual([['clay', '1'], ['stone', '2']])
    expect(piles[0]!.querySelectorAll('.res-icon-clay')).toHaveLength(1)
    expect(piles[0]!.querySelectorAll('.res-icon-stone')).toHaveLength(0)
    expect(piles[1]!.querySelectorAll('.res-icon-stone')).toHaveLength(2)

    const single = container.querySelector('[data-action-id="forest"]')!
    expect(single.querySelector('.resource-holder-group')).toBeNull()
    const pile = single.querySelector('.resource-holder')!
    expect([pile.getAttribute('data-resource'), pile.getAttribute('data-n')]).toEqual(['wood', '3'])
    expect(pile.querySelectorAll('.res-icon-wood')).toHaveLength(3)
  })

  it('shows future meeple resources on unrevealed round placeholders', () => {
    const playerA = createPlayer('p1', 'PlayerA', 'red')
    const playerB = createPlayer('p2', 'PlayerB', 'blue')
    const sheepMarket = createAction('sheep-market', 'actions.sheep-market.name')
    const futureMeeples: FutureMeeple[] = [
      {
        id: 'fm-sheep',
        cardId: 'PR05',
        playerId: 'p2',
        round: 4,
        actionId: 'sheep-market',
        resources: { sheep: 1 },
      },
      {
        id: 'fm-field',
        cardId: 'PR02',
        playerId: 'p1',
        round: 12,
        actionId: null,
        resources: { field: 1 },
      },
      {
        id: 'fm-forest',
        cardId: 'M045_TreeNursery',
        playerId: 'p2',
        round: 13,
        actionId: null,
        resources: { forest: 1 },
      },
      {
        id: 'fm-moor',
        cardId: 'M044_Swamp',
        playerId: 'p1',
        round: 13,
        actionId: null,
        resources: { moor: 1 },
      },
    ]

    const html = renderToStaticMarkup(
      <ActionBoard
        locale="en"
        baseActions={[]}
        roundSlots={[{ round: 4, action: sheepMarket }, { round: 12 }, { round: 13 }]}
        currentPlayer={playerA}
        players={[playerA, playerB]}
        futureMeeples={futureMeeples}
        scheduledEffects={[playerA, playerB].flatMap(player => collectScheduledEffectPreviews({ ...createInitialState(6069), futureMeeples }, player, new ActionHookRegistry()).map(effect => ({ ...effect, playerId: player.id })))}
        canTakeAction={() => false}
        takeAction={() => {}}
        currentRound={1}
        devMode={false}
      />,
    )

    expect(html).toContain('turn-number-placeholder')
    expect(html).toContain('title="PlayerB"')
    expect(html).toContain('data-owner-player="p2"')
    expect(html).toContain('res-icon-sheep')
    expect(html).toContain('title="PlayerA"')
    expect(html).toContain('res-icon-field')
    expect(html).toContain('title="PlayerB"')
    expect(html).toContain('res-icon-forest')
    expect(html).toContain('title="PlayerA"')
    expect(html).toContain('res-icon-moor')
  })

  it('defines future terrain resource icon classes', () => {
    const css = readFileSync(join(process.cwd(), 'client/styles/pages/game.css'), 'utf8')

    expect(css).toMatch(/\.res-icon-forest\s*\{/)
    expect(css).toMatch(/\.res-icon-moor\s*\{/)
    expect(css).toContain('/assets/moor/terrain/forest.webp')
    expect(css).toContain('/assets/moor/terrain/moor.webp')
  })

  it('shows scheduled Guests on their unrevealed round slots with the recipient color until the round starts', () => {
    const state = createInitialState(6069, { playerCount: 2 })
    const owner = state.players[1]!
    owner.color = 'blue'
    owner.guests = [
      { id: 'guest:1', round: 6, sourceCardId: 'CNL061_Employer' },
      { id: 'guest:2', round: 9, sourceCardId: 'CNL061_Employer' },
    ]
    const renderBoard = (round: number) => {
      const snapshot = serializeState({ ...state, round }, { actionHooks: new ActionHookRegistry() })
      const html = renderToStaticMarkup(<ActionBoard
        locale="en"
        baseActions={[]}
        roundSlots={[{ round: 5 }, { round: 6 }, { round: 9 }]}
        currentPlayer={snapshot.players[0]!}
        players={snapshot.players}
        futureMeeples={[]}
        scheduledEffects={snapshot.players.flatMap(player => player.scheduledEffects.map(effect => ({ ...effect, playerId: player.id })))}
        canTakeAction={() => false}
        takeAction={() => {}}
        currentRound={round}
        devMode={false}
      />)
      const container = document.createElement('div')
      container.innerHTML = html
      return Array.from(container.querySelectorAll<HTMLImageElement>('.future-effect-owner[data-player-color="blue"] img.res-icon-guest')).map(icon => ({
        isGuestPortrait: icon.getAttribute('src') === guestIcon,
        owner: icon.closest('[data-owner-player]')?.getAttribute('data-owner-player'),
        round: icon.closest('.future-meeple-holder')?.parentElement?.querySelector('.turn-round')?.textContent,
      }))
    }

    expect(renderBoard(5)).toEqual([
      { isGuestPortrait: true, owner: owner.id, round: '6' },
      { isGuestPortrait: true, owner: owner.id, round: '9' },
    ])
    expect(renderBoard(6)).toEqual([{ isGuestPortrait: true, owner: owner.id, round: '9' }])
  })

  it('renders exclusive-use round slot as locked for non-owner before its normal round', () => {
    const owner = createPlayer('p1', 'Alice', 'red')
    const viewer = createPlayer('p2', 'Bob', 'blue')
    const action = {
      ...createAction('round14', 'actions.round14.name'),
      exclusiveUse: { playerId: 'p1', sourceCardId: 'B023_FinalScenario', untilRound: 14 },
    }
    const html = renderToStaticMarkup(
      <ActionBoard
        locale="en"
        baseActions={[]}
        roundSlots={[{ round: 14, action }]}
        currentPlayer={viewer}
        players={[owner, viewer]}
        futureMeeples={[]}
        canTakeAction={() => false}
        takeAction={() => {}}
        currentRound={13}
        devMode={false}
      />,
    )

    expect(html).toContain('action-exclusive-use')
    expect(html).toContain('exclusive-locked')
    expect(html).toContain('Alice')
    expect(html).toContain('actions.round14.name')
    expect(html).toContain('disabled')
  })

  it('lets the board caller decide selectable action-space choices', () => {
    const playerA = createPlayer('p1', 'PlayerA', 'red')
    const playerB = createPlayer('p2', 'PlayerB', 'blue')
    const forest = createAction('forest', 'actions.forest.name')
    const clayPit = createAction('clay-pit', 'actions.clay-pit.name')
    const selected: string[] = []
    vi.stubGlobal('ResizeObserver', class {
      observe() {}
      disconnect() {}
    })

    render(
      <ActionBoard
        locale="en"
        baseActions={[forest, clayPit]}
        roundSlots={[]}
        currentPlayer={playerA}
        players={[playerA, playerB]}
        futureMeeples={[]}
        canTakeAction={(space) => space.id === 'forest'}
        takeAction={(space) => selected.push(space.id)}
        currentRound={1}
        devMode={false}
        actionSpaceSelectionActive={true}
      />,
    )

    const forestButton = screen.getByRole('button', { name: /Forest/i })
    const clayPitButton = screen.getByRole('button', { name: /Clay Pit/i })
    expect(forestButton).not.toBeDisabled()
    expect(clayPitButton).toBeDisabled()
    expect(forestButton.closest('.action-card-holder')?.className).toContain('choice-available')
    expect(clayPitButton.closest('.action-card-holder')?.className).toContain('choice-unavailable')
    fireEvent.click(forestButton)
    fireEvent.click(clayPitButton)
    expect(selected).toEqual(['forest'])
  })

  it('renders 5p shared expansion spaces on the board instead of the player-action row', () => {
    const players = [
      createPlayer('p1', 'PlayerA', 'red'),
      createPlayer('p2', 'PlayerB', 'blue'),
      createPlayer('p3', 'PlayerC', 'yellow'),
      createPlayer('p4', 'PlayerD', 'black'),
      createPlayer('p5', 'PlayerE', 'green'),
    ]

    const html = renderToStaticMarkup(
      <ActionBoard
        locale="en"
        baseActions={[
          createAction('lessons-56-2f', 'actions.lessons-56-2f.name'),
          createAction('copse-56', 'actions.copse-56.name'),
          createAction('hollow-56', 'actions.hollow-56.name'),
          createAction('resource-market-56', 'actions.resource-market-56.name'),
        ]}
        roundSlots={[]}
        currentPlayer={players[0]!}
        players={players}
        futureMeeples={[]}
        canTakeAction={() => true}
        takeAction={() => {}}
        currentRound={1}
        devMode={false}
      />,
    )

    expect(html).toContain('action-board--5p')
    expect(html).toContain('data-action-id="lessons-56-2f"')
    expect(html).toContain('data-action-id="copse-56"')
    expect(html).toContain('data-action-id="hollow-56"')
    expect(html).toContain('data-action-id="resource-market-56"')
    expect(html).not.toContain('player-action-cards-row')
  })

  it('renders 6p-only spaces on the 6p board', () => {
    const players = [
      createPlayer('p1', 'PlayerA', 'red'),
      createPlayer('p2', 'PlayerB', 'blue'),
      createPlayer('p3', 'PlayerC', 'yellow'),
      createPlayer('p4', 'PlayerD', 'black'),
      createPlayer('p5', 'PlayerE', 'green'),
      createPlayer('p6', 'PlayerF', 'purple'),
    ]

    const html = renderToStaticMarkup(
      <ActionBoard
        locale="en"
        baseActions={[
          createAction('farm-supplies-6', 'actions.farm-supplies-6.name'),
          createAction('resource-trade-6', 'actions.resource-trade-6.name'),
          createAction('corral-6', 'actions.corral-6.name'),
          createAction('side-job-6', 'actions.side-job-6.name'),
          createAction('improvement-6', 'actions.improvement-6.name'),
        ]}
        roundSlots={[]}
        currentPlayer={players[0]!}
        players={players}
        futureMeeples={[]}
        canTakeAction={() => true}
        takeAction={() => {}}
        currentRound={1}
        devMode={false}
      />,
    )

    expect(html).toContain('action-board--6p')
    expect(html).toContain('data-action-id="farm-supplies-6"')
    expect(html).toContain('data-action-id="resource-trade-6"')
    expect(html).toContain('data-action-id="corral-6"')
    expect(html).toContain('data-action-id="side-job-6"')
    expect(html).toContain('data-action-id="improvement-6"')
    expect(html).not.toContain('player-action-cards-row')
  })

  it('offers 44px precision targets while keeping the full 6p board overview', () => {
    const clientWidth = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(360)
    vi.stubGlobal('ResizeObserver', class {
      observe() {}
      disconnect() {}
    })
    const players = [
      createPlayer('p1', 'PlayerA', 'red'),
      createPlayer('p2', 'PlayerB', 'blue'),
      createPlayer('p3', 'PlayerC', 'yellow'),
      createPlayer('p4', 'PlayerD', 'black'),
      createPlayer('p5', 'PlayerE', 'green'),
      createPlayer('p6', 'PlayerF', 'purple'),
    ]

    const { container } = render(
      <ActionBoard
        locale="en"
        baseActions={[createAction('copse-56', 'actions.copse-56.name')]}
        roundSlots={[]}
        currentPlayer={players[0]!}
        players={players}
        futureMeeples={[]}
        canTakeAction={() => true}
        takeAction={() => {}}
        currentRound={1}
        devMode={false}
        enablePrecisionMode={true}
      />,
    )

    const wrapper = container.querySelector('.action-board-wrapper') as HTMLElement
    const board = container.querySelector('.action-board') as HTMLElement
    expect(Number(board.style.transform.match(/scale\(([^)]+)\)/)?.[1]) * 1370).toBeCloseTo(360)

    fireEvent.click(screen.getByRole('button', { name: 'Enlarge action controls' }))

    expect(screen.getByRole('button', { name: 'Show full board' })).toHaveAttribute('aria-pressed', 'true')
    expect(wrapper).toHaveClass('action-board-wrapper--precision')
    expect(Number(board.style.transform.match(/scale\(([^)]+)\)/)?.[1]) * 60).toBeCloseTo(44)
    clientWidth.mockRestore()
  })

  it('renders 5p animal market with compact icon lines that fit the original frame', () => {
    const players = [
      createPlayer('p1', 'PlayerA', 'red'),
      createPlayer('p2', 'PlayerB', 'blue'),
      createPlayer('p3', 'PlayerC', 'yellow'),
      createPlayer('p4', 'PlayerD', 'black'),
      createPlayer('p5', 'PlayerE', 'green'),
    ]

    const html = renderToStaticMarkup(
      <ActionBoard
        locale="en"
        baseActions={[createAction('animal-market-56', 'actions.animal-market-56.name')]}
        roundSlots={[]}
        currentPlayer={players[0]!}
        players={players}
        futureMeeples={[]}
        canTakeAction={() => true}
        takeAction={() => {}}
        currentRound={1}
        devMode={false}
      />,
    )

    expect(html).toContain('data-action-id="animal-market-56"')
    expect(html).not.toContain('<span class="text">Pay</span>')
    expect(html).toContain('res-icon-cattle')
    expect(html).toContain('res-icon-food')
    expect(html).toContain('Choose one')
  })

  it('keeps repeated 5p extension action frames the same size as matching original spaces', () => {
    const players = [
      createPlayer('p1', 'PlayerA', 'red'),
      createPlayer('p2', 'PlayerB', 'blue'),
      createPlayer('p3', 'PlayerC', 'yellow'),
      createPlayer('p4', 'PlayerD', 'black'),
      createPlayer('p5', 'PlayerE', 'green'),
    ]

    const html = renderToStaticMarkup(
      <ActionBoard
        locale="en"
        baseActions={[
          createAction('lessons-56-2f', 'actions.lessons-56-2f.name'),
          createAction('copse-56', 'actions.copse-56.name'),
          createAction('resource-market-56', 'actions.resource-market-56.name'),
          createAction('hollow-56', 'actions.hollow-56.name'),
          createAction('house-building-56', 'actions.house-building-56.name'),
          createAction('farm-expansion', 'actions.farm-expansion.name'),
        ]}
        roundSlots={[]}
        currentPlayer={players[0]!}
        players={players}
        futureMeeples={[]}
        canTakeAction={() => true}
        takeAction={() => {}}
        currentRound={1}
        devMode={false}
      />,
    )

    expect(html).toContain('width:1190px')
    expectActionStyle(html, 'lessons-56-2f', ['top:18px', 'left:24px', 'width:115px', 'height:94px'])
    expectActionStyle(html, 'copse-56', ['top:18px', 'left:256px', 'width:60px', 'height:83px'])
    expectActionStyle(html, 'resource-market-56', ['top:432px', 'left:192px', 'width:110px', 'height:65px'])
    expectActionStyle(html, 'hollow-56', ['top:532px', 'left:230px', 'width:60px', 'height:86px'])
    expectActionStyle(html, 'house-building-56', ['top:662px', 'left:24px', 'width:115px', 'height:134px'])
    expectActionStyle(html, 'farm-expansion', ['top:-3px', 'left:390px'])
  })

  it('keeps 6p rail frames in original action-frame sizes without overlapping the central board', () => {
    const players = [
      createPlayer('p1', 'PlayerA', 'red'),
      createPlayer('p2', 'PlayerB', 'blue'),
      createPlayer('p3', 'PlayerC', 'yellow'),
      createPlayer('p4', 'PlayerD', 'black'),
      createPlayer('p5', 'PlayerE', 'green'),
      createPlayer('p6', 'PlayerF', 'purple'),
    ]

    const html = renderToStaticMarkup(
      <ActionBoard
        locale="en"
        baseActions={[
          createAction('farm-supplies-6', 'actions.farm-supplies-6.name'),
          createAction('resource-trade-6', 'actions.resource-trade-6.name'),
          createAction('lessons-56-2f', 'actions.lessons-56-2f.name'),
          createAction('hollow-56', 'actions.hollow-56.name'),
          createAction('farm-expansion', 'actions.farm-expansion.name'),
        ]}
        roundSlots={[]}
        currentPlayer={players[0]!}
        players={players}
        futureMeeples={[]}
        canTakeAction={() => true}
        takeAction={() => {}}
        currentRound={1}
        devMode={false}
      />,
    )

    expect(html).toContain('width:1370px')
    expect(html).not.toContain('action-board-base-outline')
    expectActionStyle(html, 'farm-supplies-6', ['top:18px', 'left:52px', 'width:115px', 'height:94px'])
    expectActionStyle(html, 'resource-trade-6', ['top:138px', 'left:52px', 'width:115px', 'height:94px'])
    expectActionStyle(html, 'lessons-56-2f', ['top:18px', 'left:204px', 'width:115px', 'height:94px'])
    expectActionStyle(html, 'hollow-56', ['top:532px', 'left:410px', 'width:60px', 'height:86px'])
    expectActionStyle(html, 'farm-expansion', ['top:-3px', 'left:570px'])
  })

  it('renders visible linked action markers only when both paired spaces are on the board', () => {
    const players = [
      createPlayer('p1', 'PlayerA', 'red'),
      createPlayer('p2', 'PlayerB', 'blue'),
      createPlayer('p3', 'PlayerC', 'yellow'),
      createPlayer('p4', 'PlayerD', 'black'),
      createPlayer('p5', 'PlayerE', 'green'),
    ]
    const lessons = {
      ...createAction('lessons-56-2f', 'actions.lessons-56-2f.name'),
      linkedGroupId: 'lessons-copse-56',
    }
    const copse = {
      ...createAction('copse-56', 'actions.copse-56.name'),
      linkedGroupId: 'lessons-copse-56',
    }
    const animalMarket = {
      ...createAction('animal-market-56', 'actions.animal-market-56.name'),
      linkedGroupId: 'animal-resource-56',
    }

    const html = renderToStaticMarkup(
      <ActionBoard
        locale="en"
        baseActions={[lessons, copse, animalMarket]}
        roundSlots={[]}
        currentPlayer={players[0]!}
        players={players}
        futureMeeples={[]}
        canTakeAction={() => true}
        takeAction={() => {}}
        currentRound={1}
        devMode={false}
      />,
    )

    expect(html).toContain('class="linked-action-markers"')
    expect(html).toContain('data-linked-group-id="lessons-copse-56"')
    expect(html).toContain('data-linked-from-id="lessons-56-2f"')
    expect(html).toContain('data-linked-to-id="copse-56"')
    expect(html).not.toContain('data-linked-group-id="animal-resource-56"')
  })

  it('renders blocked linked spaces as locked and non-clickable without a worker marker', () => {
    const playerA = createPlayer('p1', 'PlayerA', 'red')
    const playerB = createPlayer('p2', 'PlayerB', 'blue')
    const playerC = createPlayer('p3', 'PlayerC', 'yellow')
    const playerD = createPlayer('p4', 'PlayerD', 'black')
    const playerE = createPlayer('p5', 'PlayerE', 'green')
    const blocked = {
      ...createAction('copse-56', 'actions.copse-56.name'),
      linkedGroupId: 'lessons-copse-56',
      blockedBy: [{ playerId: 'p1', workerId: '1', sourceSpaceId: 'lessons-56-2f' }],
    }
    const selected: string[] = []
    vi.stubGlobal('ResizeObserver', class {
      observe() {}
      disconnect() {}
    })

    render(
      <ActionBoard
        locale="en"
        baseActions={[blocked]}
        roundSlots={[]}
        currentPlayer={playerB}
        players={[playerA, playerB, playerC, playerD, playerE]}
        futureMeeples={[]}
        canTakeAction={() => true}
        takeAction={(space) => selected.push(space.id)}
        currentRound={1}
        devMode={false}
        actionSpaceSelectionActive={true}
      />,
    )

    const button = screen.getByRole('button', { name: /Copse/i })
    expect(button).toBeDisabled()
    expect(button).toHaveAccessibleName(/blocked/i)
    expect(button.closest('.action-card-holder')?.className).toContain('blocked')
    expect(button.closest('.action-card-holder')?.querySelector('.action-space-lock')).not.toBeNull()
    expect(button.closest('.action-card-holder')?.querySelector('.farmer-holder')).toBeNull()
    fireEvent.click(button)
    expect(selected).toEqual([])
  })

  it('removes the family-growth child marker when the newborn leaves the space', () => {
    const playerA = createPlayer('p1', 'PlayerA', 'red')
    const playerB = createPlayer('p2', 'PlayerB', 'blue')
    playerA.workers = [
      { id: '1', isActive: true, isNewborn: false },
      { id: '3', isActive: true, isNewborn: true },
    ]
    const wishChildren = createAction('wish-children', 'actions.wish-children.name')
    wishChildren.takenBy = [
      { playerId: 'p1', workerId: '1' },
      { playerId: 'p1', workerId: '3' },
    ]

    const withNewborn = renderToStaticMarkup(
      <ActionBoard
        locale="en"
        baseActions={[]}
        roundSlots={[{ round: 1, action: wishChildren }]}
        currentPlayer={playerA}
        players={[playerA, playerB]}
        futureMeeples={[]}
        canTakeAction={() => false}
        takeAction={() => {}}
        currentRound={1}
        devMode={false}
      />,
    )
    expect(withNewborn.match(/action-farmer-red child/g) ?? []).toHaveLength(1)
    expect(withNewborn.match(/action-farmer-red"/g) ?? []).toHaveLength(1)

    playerA.workers[1]!.isNewborn = false
    wishChildren.takenBy = [{ playerId: 'p1', workerId: '1' }]
    const afterPromotion = renderToStaticMarkup(
      <ActionBoard
        locale="en"
        baseActions={[]}
        roundSlots={[{ round: 1, action: wishChildren }]}
        currentPlayer={playerA}
        players={[playerA, playerB]}
        futureMeeples={[]}
        canTakeAction={() => false}
        takeAction={() => {}}
        currentRound={1}
        devMode={false}
      />,
    )
    expect(afterPromotion).not.toContain('action-farmer-red child')
    expect(afterPromotion.match(/action-farmer-red"/g) ?? []).toHaveLength(1)
  })

  it('shows only the current newborn once when a family-growth space is reused', () => {
    const playerA = createPlayer('p1', 'PlayerA', 'red')
    const playerB = createPlayer('p2', 'PlayerB', 'blue')
    playerA.workers = [
      { id: '1', isActive: true, isNewborn: false },
      { id: '3', isActive: true, isNewborn: false },
      { id: '4', isActive: true, isNewborn: true },
    ]
    const urgentWishChildren = createAction('urgent-wish-children', 'actions.urgent-wish-children.name')
    urgentWishChildren.takenBy = [
      { playerId: 'p1', workerId: '1' },
      { playerId: 'p1', workerId: '3' },
      { playerId: 'p1', workerId: '4' },
    ]

    const html = renderToStaticMarkup(
      <ActionBoard
        locale="en"
        baseActions={[]}
        roundSlots={[{ round: 1, action: urgentWishChildren }]}
        currentPlayer={playerA}
        players={[playerA, playerB]}
        futureMeeples={[]}
        canTakeAction={() => false}
        takeAction={() => {}}
        currentRound={1}
        devMode={false}
      />,
    )

    expect(html.match(/action-farmer-red child/g) ?? []).toHaveLength(1)
    expect(html.match(/action-farmer-red"/g) ?? []).toHaveLength(2)
    expect(html).not.toContain('has-offspring')
    expect(html).toMatch(
      /action-farmer-stack"[^>]*><div class="action-farmer action-farmer-red"><\/div><\/div>[\s\S]*action-farmer-stack"[^>]*><div class="action-farmer action-farmer-red"><\/div><\/div>[\s\S]*action-farmer-stack"[^>]*><div class="action-farmer action-farmer-red child"><\/div><\/div>/,
    )
  })

  it('shows a dispatched Guest as the Guest portrait ringed in its owner colour, unlike a family member', () => {
    const locale = 'action-board-guest-fixture'
    registerLanguagePack({ version: 1, locale, messages: {
      'ui.guest.marker': "{player}'s Guest ({card})",
      'cardFaces.CI073_Guest.name': 'Guest',
      'cardFaces.CG062_AnimalFarm.name': 'Animal Farm',
    } })
    const anna = createPlayer('p1', 'Anna', 'blue')
    const ben = createPlayer('p2', 'Ben', 'red')
    anna.guests = [{ id: 'guest:1', sourceCardId: 'CI073_Guest', round: 1, dispatched: true }]
    ben.guests = [{ id: 'guest:1', sourceCardId: 'CG062_AnimalFarm', round: 1, dispatched: true }]
    const forest = createAction('forest', 'actions.forest.name')
    forest.takenBy = [{ playerId: 'p1', workerId: 'guest:1', guest: true }]
    const clayPit = createAction('clay-pit', 'actions.clay-pit.name')
    clayPit.takenBy = [{ playerId: 'p1', workerId: '1' }, { playerId: 'p2', workerId: 'guest:1', guest: true }]
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })

    const { container } = render(<ActionBoard locale={locale}
      baseActions={[forest, clayPit]} roundSlots={[]} currentPlayer={anna} players={[anna, ben]} futureMeeples={[]}
      canTakeAction={() => false} takeAction={vi.fn()} currentRound={1} devMode={false} />)
    const holder = (actionId: string) =>
      container.querySelector(`[data-action-id="${actionId}"]`)!.closest('.action-card-holder')!.querySelector('.farmer-holder')!

    const guest = holder('forest').querySelector('.action-guest')
    expect(guest).toHaveClass('action-farmer-blue')
    expect(guest).not.toHaveClass('action-farmer')
    expect(guest?.querySelector('img.action-guest-icon')).toHaveAttribute('src', guestIcon)
    expect(holder('forest').querySelector('.action-farmer')).toBeNull()
    expect(guest?.closest('.action-farmer-stack')).toHaveAttribute('title', "Anna's Guest (Guest)")

    const tokens = [...holder('clay-pit').querySelectorAll('.action-farmer-stack > *')]
    expect(tokens.map(token => token.className)).toEqual(['action-farmer action-farmer-blue', 'action-guest action-farmer-red'])
    expect(tokens[1]?.closest('.action-farmer-stack')).toHaveAttribute('title', "Ben's Guest (Animal Farm)")
    expect(holder('clay-pit')).toHaveAttribute('data-n', '2')
  })
})
