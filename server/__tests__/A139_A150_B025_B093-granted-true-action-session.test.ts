import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { CardImpl } from '../../shared/cards/registry'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { familySize, markAllWorkersUsed, setWorkersAtHome } from '../../shared/domain/player'
import type { InitialStateOptions } from '../../shared/session/state-constants'
import { createWorkSession, revealRoundSpaces } from './_helpers/session-fixtures'
import { orderReactionsManually } from './_helpers/trigger-select'

type Option = { value: string; sourceCard?: string; labelKey?: string; disabled?: boolean }
const STABLES_WATCHER = 'TEST_TrueStablesWatcher'
const stablesWatcher: CardImpl = { listeners: [{
  id: STABLES_WATCHER, cardIds: [STABLES_WATCHER], actions: ['stables'], phases: ['after'], requiresTrueAction: true, mandatory: true,
  handler: () => ({ sourceCard: STABLES_WATCHER, flow: { type: 'leaf', actionId: 'gain', sourceCard: STABLES_WATCHER, params: { food: 1 } } }),
}] }

const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(s => s.dispose()))

const options = (r: SessionResponse): Option[] => r.interaction.stateId === 'wait' ? ((r.interaction.request as { options?: Option[] }).options ?? []) : []
const kind = (r: SessionResponse) => r.interaction.stateId === 'wait' ? r.interaction.request.kind : r.interaction.stateId
const make = (configure: (state: GameState, owner: PlayerState) => void, extra: InitialStateOptions = {}) => {
  const s = createWorkSession({ seed: 9405, options: { playerCount: 2, ...extra }, cardImpls: { [STABLES_WATCHER]: stablesWatcher }, configure: state => {
    state.round = 5
    state.currentPlayerIndex = 0
    orderReactionsManually(state)
    for (const p of state.players) {
      setWorkersAtHome(state, p, 2)
      Object.assign(p, { minorHand: ['__test_placeholder__'], occupationHand: ['__test_placeholder__'], minorPlayed: [], occupationPlayed: [], improvements: [], cardStates: {}, fields: [], pastures: [], fenceSegments: [], stableTiles: [], stableAnimals: {}, houseAnimals: {} })
      Object.assign(p.resources, { wood: 0, clay: 0, reed: 0, stone: 0, food: 10, grain: 0, vegetable: 0, sheep: 0, boar: 0, cattle: 0 })
    }
    configure(state, state.players[0]!)
  } })
  sessions.push(s)
  return s
}
const choose = (s: GameSession, r: SessionResponse, value: string) => {
  const next = s.resolveChoice(r.interaction.stateId === 'wait' ? r.interaction.playerIndex : 0, value)
  expect(next.ok, next.ok ? '' : next.error).toBe(true)
  return next
}
const drive = (s: GameSession, r: SessionResponse, pick: (r: SessionResponse) => string | null) => {
  for (let i = 0; i < 12 && r.ok && r.interaction.stateId === 'wait' && kind(r) !== 'confirm-next-player'; i++) {
    const value = pick(r)
    if (value === null) break
    r = choose(s, r, value)
  }
  return r
}
const firstNonSkip = (r: SessionResponse) => options(r).find(o => !o.value.startsWith('__') && !o.disabled)?.value ?? null

describe('granted named actions count as taking that action', () => {
  const hollowWardenBonus = (throughCard: boolean) => {
    const s = make((state, owner) => {
      owner.occupationPlayed = ['A087_Conservator', 'A088_HedgeKeeper']
      owner.minorPlayed = ['G038_CustomImprovements']
      owner.improvements = ['Major_Fireplace1']
      state.availableMajorImprovements = state.availableMajorImprovements.filter(c => c !== 'Major_Fireplace1')
      owner.minorHand = ['A060_OrientalFireplace']
      owner.occupationHand = ['A139_HollowWarden']
      owner.resources.clay = 5
      revealRoundSpaces(state, 'major-improvement')
    }, { playerCount: 3 })
    const r = drive(s, s.takeAction(0, throughCard ? 'lessons' : 'major-improvement'), x =>
      (options(x).find(o => o.value === 'A139_HollowWarden') ?? options(x).find(o => o.value.includes('A060')))?.value ?? firstNonSkip(x))
    const owner = r.state.players[0]!
    expect(owner.minorPlayed).toContain('A060_OrientalFireplace')
    return owner.cardStates.G038_CustomImprovements?.counters?.bonusVp ?? 0
  }

  it('A139_HollowWarden Major Improvement action triggers G038_CustomImprovements', () => {
    expect(hollowWardenBonus(true)).toBe(1)
  })

  it('A139_HollowWarden gives the same bonus as the Major Improvement space', () => {
    expect(hollowWardenBonus(false)).toBe(1)
  })

  const stagehandBuild = (branch: 'construct' | 'stables' | 'farm-expansion') => {
    const s = make((state, owner) => {
      owner.occupationPlayed = branch === 'farm-expansion' ? [] : ['A150_Stagehand']
      owner.minorPlayed = ['A021_FamilyFriendHome', STABLES_WATCHER]
      Object.assign(owner.resources, { wood: 7, reed: 2 })
      owner.rooms = 3
      owner.roomTiles = [{ row: 1, col: 0 }, { row: 2, col: 0 }, { row: 1, col: 1 }]
      state.currentPlayerIndex = branch === 'farm-expansion' ? 0 : 1
    }, { playerCount: 4 })
    let r = s.takeAction(branch === 'farm-expansion' ? 0 : 1, branch === 'farm-expansion' ? 'farm-expansion' : 'traveling-players')
    const label = branch === 'stables' ? 'actions.stables.name' : 'actions.construct.name'
    for (let i = 0; i < 10 && r.ok && r.interaction.stateId === 'wait' && kind(r) !== 'confirm-next-player'; i++) {
      if (kind(r) === 'confirm-player-switch') {
        r = s.resolveChoice((r.interaction.request as unknown as { fromPlayerIndex: number }).fromPlayerIndex, 'confirm')
        continue
      }
      if (kind(r) === 'farm-select') {
        const farmType = (r.interaction as unknown as { request: { farm: { farmType: string } } }).request.farm.farmType
        if (branch !== 'stables' && farmType === 'stable') break
        r = s.commitSelectionChoice(0, branch === 'stables' ? { stables: [{ row: 2, col: 4 }] } : { rooms: [{ row: 2, col: 1 }], stables: [] })
        expect(r.ok, r.ok ? '' : r.error).toBe(true)
        continue
      }
      const pick = options(r).find(o => o.labelKey === label)?.value ?? firstNonSkip(r)
      if (!pick) break
      r = choose(s, r, pick)
    }
    const owner = r.state.players[0]!
    return { rooms: owner.rooms, stables: owner.stableTiles.length, family: familySize(owner), food: owner.resources.food }
  }

  it('A150_Stagehand Build Rooms triggers A021_FamilyFriendHome like Farm Expansion', () => {
    const viaCard = stagehandBuild('construct')
    const viaSpace = stagehandBuild('farm-expansion')
    expect(viaCard.rooms).toBe(4)
    expect(viaSpace.rooms).toBe(4)
    expect(viaCard.family).toBe(viaSpace.family)
    expect(viaCard.family).toBe(3)
  })

  it('A150_Stagehand Build Stables counts as a Build Stables action', () => {
    const viaCard = stagehandBuild('stables')
    expect(viaCard.stables).toBe(1)
    expect(viaCard.rooms).toBe(3)
    expect(viaCard.food).toBe(11)
  })

  const breadPaddleClay = (throughCard: boolean) => {
    const s = make((state, owner) => {
      owner.minorPlayed = ['B025_BreadPaddle']
      owner.occupationPlayed = ['H122_BrickBuilder']
      owner.occupationHand = ['A116_WoodCutter']
      owner.improvements = ['Major_Fireplace1']
      state.availableMajorImprovements = state.availableMajorImprovements.filter(c => c !== 'Major_Fireplace1')
      owner.resources.grain = 1
      revealRoundSpaces(state, 'grain-utilization')
    })
    const r = drive(s, s.takeAction(0, throughCard ? 'lessons' : 'grain-utilization'), x =>
      (options(x).find(o => o.value === 'A116_WoodCutter') ?? options(x).find(o => /bake/i.test(JSON.stringify(o))))?.value ?? firstNonSkip(x))
    expect(r.state.players[0]!.resources.grain).toBe(0)
    return r.state.players[0]!.resources.clay
  }

  it('B025_BreadPaddle Bake Bread action triggers H122_BrickBuilder', () => {
    expect(breadPaddleClay(true)).toBe(2)
  })

  it('B025_BreadPaddle gives the same clay as baking at Grain Utilization', () => {
    expect(breadPaddleClay(false)).toBe(2)
  })

  const confidantSow = (declineSow: boolean) => {
    const s = make((state, owner) => {
      owner.occupationPlayed = ['G142_ManureShoveler']
      owner.occupationHand = ['B093_Confidant']
      owner.resources.grain = 1
      owner.resources.sheep = 2
      owner.pastures = [{ id: 'sh', animalType: 'sheep', animalCount: 2, size: 2, stables: 0, tiles: [{ row: 0, col: 3 }, { row: 0, col: 4 }] }] as never
      owner.fields = [{ row: 0, col: 2, stacks: [] }]
      revealRoundSpaces(state, 'grain-utilization')
    }, { playerCount: 3 })
    drive(s, s.takeAction(0, 'lessons'), x => options(x).find(o => o.value === 'B093_Confidant')?.value ?? firstNonSkip(x))
    const state = s.getState().state
    state.players.forEach(p => markAllWorkersUsed(state, p))
    s.loadState(state)
    let r = s.performRoundEnd()
    for (let i = 0; i < 12 && r.ok && r.interaction.stateId === 'wait' && kind(r) !== 'farm-select'; i++) {
      if (kind(r) === 'animal-reorg') {
        r = s.resolveChoice(0, 'confirm', { zones: (r.interaction as unknown as { request: { zones: Array<{ animalCount: number }> } }).request.zones.filter(z => z.animalCount > 0) })
        continue
      }
      const sow = options(r).find(o => /sow/i.test(JSON.stringify(o)))?.value
      if (sow && declineSow && r.interaction.stateId === 'wait' && r.interaction.sourceCard === 'B093_Confidant') {
        const skip = options(r).find(o => o.value === '__skip__')
        if (skip) { r = choose(s, r, skip.value); break }
      }
      r = choose(s, r, sow ?? options(r).find(o => o.labelKey === 'actions.receive.name')?.value ?? firstNonSkip(r) ?? 'confirm')
    }
    return r
  }

  it('B093_Confidant Sow action triggers G142_ManureShoveler before the sow', () => {
    const r = confidantSow(false)
    expect(kind(r)).toBe('farm-select')
    expect(r.state.round).toBe(6)
    expect(r.state.players[0]!.resources.grain).toBe(2)
  })

  it('B093_Confidant skipped leaves G142_ManureShoveler silent', () => {
    const r = confidantSow(true)
    expect(r.state.round).toBe(6)
    expect(r.state.players[0]!.resources.grain).toBe(1)
  })
})
