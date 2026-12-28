import { afterEach, describe, expect, it } from 'vitest'
import { GameSession, type SessionResponse } from '../game/authoritative-session'
import { revealRoundSpaces } from './_helpers/session-fixtures'
import { stabilizeRandomHands } from './_helpers/stabilize-random-hands'
import { markAllWorkersUsed, setActiveWorkerCount, setWorkersAtHome } from '../../shared/domain/player'
import type { GameState, PlayerState } from '../../shared/contract/types'

const FILLER = '__test_placeholder__'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(s => s.dispose()))

const setup = (round: number, configure: (state: GameState) => void, playerCount = 2) => {
  const session = new GameSession(9100 + round, undefined, { playerCount })
  sessions.push(session)
  stabilizeRandomHands(session.state.players)
  const state = session.getState().state
  state.currentPlayerIndex = 0
  state.round = round
  state.roundPhase = 'work'
  state.actionSpaces.forEach(space => { space.takenBy = [] })
  state.players.forEach(player => {
    setWorkersAtHome(state, player, 2)
    Object.assign(player, {
      minorHand: [FILLER], occupationHand: [FILLER], minorPlayed: [], occupationPlayed: [], improvements: [], cardStates: {},
      fields: [], pastures: [], fenceSegments: [], stableTiles: [], stableAnimals: {}, houseAnimals: {},
    })
    player.resources = { ...player.resources, wood: 0, clay: 0, reed: 0, stone: 0, food: 10, grain: 0, vegetable: 0, sheep: 0, boar: 0, cattle: 0, begging: 0 }
  })
  configure(state)
  session.loadState(state)
  return session
}

const opts = (r: SessionResponse) => r.interaction.stateId === 'wait' ? r.interaction.request.options ?? [] : []
const isSkip = (v: string) => ['__skip__', '__pass__', '__done__'].includes(v)
const kind = (r: SessionResponse) => r.interaction.stateId === 'wait' ? r.interaction.request.kind : r.interaction.stateId
const offered = (r: SessionResponse, card: string) => r.interaction.stateId === 'wait'
  && kind(r) !== 'engine-blocked'
  && (opts(r).some(o => (o.sourceCard === card || o.value === card) && !isSkip(o.value)) || (r.interaction.sourceCard === card && opts(r).some(o => !isSkip(o.value))))
const accept = (s: GameSession, r: SessionResponse, card: string) => {
  for (let i = 0; i < 6 && r.ok && offered(r, card) && kind(r) === 'choice'; i++) {
    const o = opts(r).find(x => !x.disabled && !isSkip(x.value) && (x.value === card || x.sourceCard === card))
      ?? opts(r).find(x => !x.disabled && !isSkip(x.value))
    if (!o || r.interaction.stateId !== 'wait') break
    r = s.resolveChoice(r.interaction.playerIndex, o.value)
    expect(r.ok, r.error).toBe(true)
  }
  return r
}
const switches = (s: GameSession, r: SessionResponse) => {
  for (let i = 0; i < 3 && r.interaction.stateId === 'wait' && r.interaction.request.kind === 'confirm-player-switch'; i++) {
    r = s.resolveChoice(r.interaction.request.fromPlayerIndex, 'confirm')
  }
  return r
}
const P = (r: SessionResponse, i = 0) => r.state.players[i]!
const playMinor = (s: GameSession, card: string) => {
  let r = s.takeAction(0, 'meeting-place')
  for (let i = 0; i < 3 && P(r).minorHand.includes(card) && r.interaction.stateId === 'wait'; i++) {
    const o = opts(r).find(x => x.value === card) ?? opts(r).find(x => x.value.startsWith('action-improvement-'))
    if (!o) break
    r = s.resolveChoice(0, o.value)
  }
  return r
}
const fiveInSix = (p: PlayerState, state: GameState, people: number) => {
  setActiveWorkerCount(p, people)
  p.workers.forEach(w => { w.isNewborn = false })
  setWorkersAtHome(state, p, 2)
  p.roomTiles = [0, 1, 2].flatMap(row => [{ row, col: 0 }, { row, col: 1 }])
  p.rooms = 6
}

describe('C cards check their own target after their fee', () => {
  it.each([[false, true], [true, false]])('C018_RollOverPlow with stables blocking every plowable tile=%s is offered=%s', (blocked, expected) => {
    const s = setup(5, st => {
      const p = st.players[0]!
      p.minorPlayed = ['C018_RollOverPlow']
      p.fields = [0, 1, 2].map(col => ({ row: 0, col, stacks: [{ kind: 'grain' as const, remaining: 2 }] }))
      p.stableTiles = blocked ? [{ row: 0, col: 3 }, { row: 1, col: 1 }, { row: 1, col: 2 }, { row: 1, col: 0 }] : []
    })
    const r = s.getState()
    expect(r.interaction.anytimeActions.some(a => a.id === 'C18-roll-over-plow-anytime')).toBe(expected)
    if (!expected) return
    const started = s.takeAnytimeAction(0, 'C18-roll-over-plow-anytime')
    expect(started.ok, started.error).toBe(true)
    const next = s.commitSelectionChoice(0, { positions: [{ row: 0, col: 2 }] })
    expect(next.ok, next.error).toBe(true)
    expect(kind(next)).toBe('farm-select')
  })

  it.each([[0, false], [1, true]])('C091_PlowHero with %i plowable tiles is offered=%s', (tiles, expected) => {
    const s = setup(5, st => {
      const p = st.players[0]!
      p.occupationPlayed = ['C091_PlowHero']
      p.resources.grain = 1
      p.fields = [{ row: 0, col: 0, stacks: [] }]
      p.stableTiles = tiles ? [] : [{ row: 0, col: 1 }]
      revealRoundSpaces(st, 'cultivation')
    })
    const r = s.takeAction(0, 'cultivation')
    expect(r.ok, r.error).toBe(true)
    expect(offered(r, 'C091_PlowHero')).toBe(expected)
    expect(P(r).resources.food).toBe(10)
    if (expected) expect(kind(accept(s, r, 'C091_PlowHero'))).toBe('farm-select')
  })

  it.each([[5, false], [4, true]])('C092_AutumnMother with %i people in 6 rooms is offered=%s', (people, expected) => {
    const s = setup(4, st => {
      fiveInSix(st.players[0]!, st, people)
      st.players[0]!.occupationPlayed = ['C092_AutumnMother']
      st.players.forEach(x => { x.resources.food = 20; markAllWorkersUsed(st, x) })
    })
    const r = s.performRoundEnd()
    expect(r.ok, r.error).toBe(true)
    expect(offered(r, 'C092_AutumnMother')).toBe(expected)
    if (!expected) return
    const accepted = accept(s, r, 'C092_AutumnMother')
    expect(kind(accepted)).not.toBe('engine-blocked')
    expect(P(accepted).workers).toHaveLength(5)
  })

  it.each([[[] as string[], false], [['A125_Priest', 'A133_Braggart'], true]] as const)('C152_Puppeteer with hand %j is offered=%s', (hand, expected) => {
    const s = setup(5, st => {
      st.players[0]!.occupationPlayed = ['C152_Puppeteer']
      st.players[0]!.occupationHand = [...hand]
      st.players[0]!.resources.food = 5
      st.actionSpaces.find(a => a.id === 'traveling-players')!.resources.food = 2
      st.currentPlayerIndex = 1
    }, 4)
    let r = switches(s, s.takeAction(1, 'traveling-players'))
    expect(offered(r, 'C152_Puppeteer')).toBe(expected)
    expect(P(r).resources.food).toBe(5)
    if (!expected) return
    r = accept(s, r, 'C152_Puppeteer')
    expect(P(r).occupationPlayed).toContain('A125_Priest')
  })

  it.each([[0, false], [4, true]])('C016_FieldFences with %i wood and no field is offered=%s', (wood, expected) => {
    const s = setup(5, st => {
      st.players[0]!.minorHand = ['C016_FieldFences']
      st.players[0]!.resources.food = 2
      st.players[0]!.resources.wood = wood
    })
    let r = playMinor(s, 'C016_FieldFences')
    expect(P(r).minorPlayed).toContain('C016_FieldFences')
    expect(offered(r, 'C016_FieldFences')).toBe(expected)
    if (!expected) return
    r = accept(s, r, 'C016_FieldFences')
    expect(kind(r)).toBe('farm-select')
  })

  it.each([[[] as string[], false], [['A030_BakingSheet'], true]] as const)('C096_Merchant with remaining hand %j is offered=%s', (rest, expected) => {
    const s = setup(5, st => {
      st.players[0]!.occupationPlayed = ['C096_Merchant']
      st.players[0]!.resources.wood = 2
      st.players[0]!.resources.food = 1
      st.players[0]!.minorHand = ['B058_CrackWeeder', ...rest]
    })
    const r = playMinor(s, 'B058_CrackWeeder')
    expect(P(r).minorPlayed).toContain('B058_CrackWeeder')
    expect(offered(r, 'C096_Merchant')).toBe(expected)
    expect(P(r).resources.food).toBe(2)
    if (!expected) return
    const accepted = accept(s, r, 'C096_Merchant')
    expect(P(accepted).resources.food).toBe(1)
  })

  it.each([[true, false], [false, true]])('C149_ResourceRecycler with every room tile surrounded=%s is offered=%s', (surrounded, expected) => {
    const s = setup(5, st => {
      const o = st.players[0]!
      o.occupationPlayed = ['C149_ResourceRecycler']
      o.houseType = 'clay'
      o.resources.food = 5
      if (surrounded) o.fields = [{ row: 0, col: 0, stacks: [] }, { row: 1, col: 1, stacks: [] }, { row: 2, col: 1, stacks: [] }]
      const q = st.players[1]!
      q.houseType = 'clay'
      q.resources.stone = 5
      q.resources.reed = 2
      revealRoundSpaces(st, 'house-redevelopment')
      st.currentPlayerIndex = 1
    }, 4)
    let r = s.takeAction(1, 'house-redevelopment')
    for (let i = 0; i < 6 && r.interaction.stateId === 'wait' && !offered(r, 'C149_ResourceRecycler'); i++) {
      if (r.interaction.request.kind === 'confirm-player-switch') { r = switches(s, r); continue }
      if (r.interaction.playerIndex !== 1) break
      const o = opts(r).find(x => isSkip(x.value)) ?? opts(r)[0]
      if (!o) break
      r = s.resolveChoice(1, o.value)
    }
    expect(P(r, 1).houseType).toBe('stone')
    expect(offered(r, 'C149_ResourceRecycler')).toBe(expected)
    expect(P(r).resources.food).toBe(5)
    if (!expected) return
    r = accept(s, r, 'C149_ResourceRecycler')
    expect(P(r).resources.food).toBe(3)
    expect(kind(r)).toBe('farm-select')
  })
})
