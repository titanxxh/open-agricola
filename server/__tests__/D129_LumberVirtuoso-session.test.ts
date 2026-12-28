import { describe, expect, it, afterEach } from 'vitest'
import { GameSession } from '../game/authoritative-session'
import { stabilizeRandomHands } from './_helpers/stabilize-random-hands'

import { markAllWorkersUsed } from '../../shared/domain/player'
import '../../shared/cards/D/D129_LumberVirtuoso'
import type { ActionChoiceOption } from '../../shared/contract/types'
import type { SessionResponse } from '../../shared/session/session-core'
import type { GameState } from '../../shared/contract/types'
import assert from 'node:assert/strict'
import * as audit51Family from './_helpers/audit/ae-negative-51-family'
import { createWorkSession } from './_helpers/session-fixtures'

describe('D129_LumberVirtuoso session', () => {
  const setup = (options?: {
    wood?: number
    houseType?: 'wood' | 'clay' | 'stone'
    round?: number
    food?: number
  }) => {
    const session = new GameSession(42)
    stabilizeRandomHands(session.state.players)
    const state = session.getState().state
    state.players = state.players.slice(0, 2)
    state.currentPlayerIndex = 0
    state.round = options?.round ?? 4
    state.players.forEach((player) => {
      markAllWorkersUsed(state, player)
      player.resources.food = options?.food ?? 10
    })

    const player = state.players[0]!
    player.occupationPlayed.push('D129_LumberVirtuoso')
    player.houseType = options?.houseType ?? 'wood'
    player.resources.wood = options?.wood ?? 8

    session.loadState(state)
    return session
  }

  it('presents optional choice during harvest when wood >= 5', () => {
    const session = setup({ wood: 8 })
    const resp = session.performRoundEnd()
    expect(resp.interaction.stateId).toBe('wait')
    if (resp.interaction.stateId !== 'wait') return
    const skipOption = resp.interaction.request.options?.find((o: ActionChoiceOption) => o.value === '__skip__')
    expect(skipOption).toBeDefined()
  })

  it('can skip the optional flow and continue harvest normally', () => {
    const session = setup({ wood: 8 })
    let resp = session.performRoundEnd()
    expect(resp.interaction.stateId).toBe('wait')
    if (resp.interaction.stateId !== 'wait') return

    resp = session.resolveChoice(0, '__skip__')
    const finalState = drainHarvest(session, resp)
    expect(finalState.players[0]!.resources.wood).toBe(8)
  })

  it('NOT triggered when wood < 5', () => {
    const session = setup({ wood: 4 })
    const resp = session.performRoundEnd()
    expect(resp.interaction.stateId).toBe('idle')
  })

  it('NOT triggered in non-harvest round', () => {
    const session = setup({ wood: 8, round: 3 })
    const resp = session.performRoundEnd()
    expect(resp.state.round).toBe(4)
    expect(resp.state.roundPhase).toBe('work')
    expect(resp.state.players[0]!.resources.wood).toBe(8)
  })

  it('choosing stables: discards excess wood, then prompts stable placement; no room branch without reed', () => {
    const session = setup({ wood: 8, houseType: 'wood' })
    let resp = session.performRoundEnd()
    expect(resp.interaction.stateId).toBe('wait')
    if (resp.interaction.stateId !== 'wait') return

    const xorOptions = resp.interaction.request.options?.filter((o: ActionChoiceOption) => o.value !== '__skip__') ?? []
    expect(xorOptions.length).toBe(1)
    expect(JSON.stringify(xorOptions)).not.toContain('construct')

    resp = session.resolveChoice(0, xorOptions[0]!.value)

    const player = resp.state.players[0]!
    expect(player.resources.wood).toBe(5)

    expect(resp.interaction.stateId).toBe('wait')
  })

  it('offers no Wood Room branch in a clay house', () => {
    const session = setup({ wood: 8, houseType: 'clay' })
    const state = session.getState().state
    state.players[0]!.resources.reed = 2
    session.loadState(state)

    const resp = session.performRoundEnd()
    expect(resp.interaction.stateId).toBe('wait')
    if (resp.interaction.stateId !== 'wait') return
    const branches = resp.interaction.request.options?.filter((o: ActionChoiceOption) => o.value !== '__skip__') ?? []
    expect(branches.length).toBe(1)
    expect(JSON.stringify(branches)).not.toContain('construct')
    expect(resp.state.players[0]!.resources.wood).toBe(8)
  })

  it('choosing construct (wood rooms): discards excess wood, then prompts room placement', () => {
    const session = setup({ wood: 8, houseType: 'wood' })
    const state = session.getState().state
    state.players[0]!.resources.reed = 5
    session.loadState(state)

    let resp = session.performRoundEnd()
    expect(resp.interaction.stateId).toBe('wait')
    if (resp.interaction.stateId !== 'wait') return

    const xorOptions = resp.interaction.request.options?.filter((o: ActionChoiceOption) => o.value !== '__skip__') ?? []
    expect(xorOptions.length).toBe(2)

    resp = session.resolveChoice(0, xorOptions[1]!.value)

    const player = resp.state.players[0]!
    expect(player.resources.wood).toBe(5)

    expect(resp.interaction.stateId).toBe('wait')
  })

  it('with exactly 5 wood, no excess to pay — still offers action', () => {
    const session = setup({ wood: 5 })
    const resp = session.performRoundEnd()
    expect(resp.interaction.stateId).toBe('wait')
    if (resp.interaction.stateId !== 'wait') return

    const activateOption = resp.interaction.request.options?.find((o: ActionChoiceOption) => o.value !== '__skip__')
    expect(activateOption).toBeDefined()
  })

  it('clay house: only stables option (no construct for non-wood house)', () => {
    const session = setup({ wood: 8, houseType: 'clay' })
    let resp = session.performRoundEnd()
    expect(resp.interaction.stateId).toBe('wait')
    if (resp.interaction.stateId !== 'wait') return

    const activateOption = resp.interaction.request.options?.find((o: ActionChoiceOption) => o.value !== '__skip__')
    expect(activateOption).toBeDefined()
    resp = session.resolveChoice(0, activateOption!.value)

    const player = resp.state.players[0]!
    expect(player.resources.wood).toBe(5)
  })
})

function drainHarvest(session: GameSession, resp: SessionResponse): SessionResponse | GameState {
  let current = resp
  let safety = 50
  while (safety-- > 0) {
    if (current.interaction.stateId !== 'wait') return current.state
    if (current.interaction.stateId === 'wait' && current.interaction.request.kind === 'feed') {
      current = session.resolveChoice(current.interaction.playerIndex, 'confirm', { selections: [] })
    } else if (current.interaction.stateId === 'wait' && current.interaction.promptKey === 'ui.interactionAnimalReorg') {
      current = session.resolveChoice(
        current.interaction.playerIndex, 'confirm',
        current.interaction.request.zones,
      )
    } else if (current.interaction.stateId === 'wait') {
      const skipOpt = current.interaction.request.options?.find((o: ActionChoiceOption) => o.value === '__skip__')
      if (skipOpt) {
        current = session.resolveChoice(current.interaction.playerIndex ?? 0, '__skip__')
      } else {
        current = session.resolveChoice(
          current.interaction.playerIndex ?? 0,
          current.interaction.request.options[0]!.value,
        )
      }
    } else {
      break
    }
  }
  return current.state
}

describe('ae-negative-51-family', () => {
  const { sessions, ok, options, save, setup, choose, finish, completeRound, build, offer } = audit51Family
  afterEach(() => sessions.splice(0).forEach(s => s.dispose()))
  it('D129 N1 real harvest discards excess wood to five before ordinary paid stable or wood room', () => {
    for (const mode of ['stable-five', 'stable-eight', 'room']) {
      const s = setup('D129_LumberVirtuoso', 4, state => Object.assign(state.players[0]!.resources, { wood: mode === 'stable-five' ? 5 : 8, reed: 2 }))
      let r = offer(s, completeRound(s), 'D129_LumberVirtuoso')
      r = choose(s, r, o => mode === 'room' ? o.labelKey === 'actions.construct.name' || JSON.stringify(o.descriptionPreview).includes('actions.construct.name') : o.labelKey === 'actions.stables.name' || JSON.stringify(o.descriptionPreview).includes('actions.stables.name'))
      if (mode === 'room')
        r = build(s, r)
      else {
        assert.ok(r.interaction.stateId === 'wait' && r.interaction.request.kind === 'farm-select' && r.interaction.request.farm.farmType === 'stable')
        r = ok(s.commitSelectionChoice(0, { stables: [r.interaction.request.farm.selectableTiles[0]!] }))
      }
      r = finish(s, r)
      assert.equal(r.state.players[0]!.resources.wood, mode === 'room' ? 0 : 3)
      assert.equal(r.state.players[0]!.resources.reed, mode === 'room' ? 0 : 2)
      assert.equal(r.state.players[0]!.rooms, mode === 'room' ? 3 : 2)
      assert.equal(r.state.players[0]!.stableTiles.length, mode === 'room' ? 0 : 1)
      save(`D129-N1-${mode}`, r)
    }
  })
  it('D129 N2 four wood optional decline and nonwood-house room exclusion preserve resources', () => {
    for (const mode of ['short', 'decline', 'clay']) {
      const s = setup('D129_LumberVirtuoso', 4, state => {
        Object.assign(state.players[0]!.resources, { wood: mode === 'short' ? 4 : 8, reed: 2 })
        if (mode === 'clay')
          state.players[0]!.houseType = 'clay'
      })
      let r = completeRound(s)
      if (mode === 'clay') {
        r = offer(s, r, 'D129_LumberVirtuoso')
        assert.ok(!options(r).some(o => o.labelKey === 'actions.construct.name'))
      }
      r = finish(s, r)
      assert.equal(r.state.players[0]!.resources.wood, mode === 'short' ? 4 : 8)
      assert.equal(r.state.players[0]!.rooms, 2)
      assert.equal(r.state.players[0]!.stableTiles.length, 0)
      save(`D129-N2-${mode}`, r)
    }
  })
})

describe('D129 Lumber Virtuoso discards its excess wood', () => {
  const sessions: GameSession[] = []
  afterEach(() => sessions.splice(0).forEach(s => s.dispose()))
  const harvest = (wood: number, minor?: string) => {
    const s = createWorkSession({ seed: 129, options: { playerCount: 3 }, configure: st => {
      st.round = 4
      st.players.forEach(p => { p.minorHand = ['__test_placeholder__']; p.occupationHand = ['__test_placeholder__']; p.resources.food = 30; markAllWorkersUsed(st, p) })
      const p = st.players[0]!
      p.occupationPlayed.push('D129_LumberVirtuoso')
      if (minor) p.minorPlayed.push(minor)
      p.resources.wood = wood
      p.resources.reed = 0
    } })
    sessions.push(s)
    const start = s.state.events.length
    return { s, start, r: s.performRoundEnd() }
  }
  const offer = (r: SessionResponse) => r.interaction.stateId === 'wait'
    && (r.interaction.sourceCard === 'D129_LumberVirtuoso' || (r.interaction.request.options ?? []).some(o => o.sourceCard === 'D129_LumberVirtuoso'))

  it('discards the wood above 5 before the stables', () => {
    const { s, start, r: first } = harvest(7)
    assert.ok(offer(first), JSON.stringify(first.interaction))
    if (first.interaction.stateId !== 'wait') return
    const stables = first.interaction.request.options!.find(o => o.value !== '__skip__')!
    const r = s.resolveChoice(0, stables.value)
    assert.equal(r.ok, true, r.error)
    assert.equal(r.state.players[0]!.resources.wood, 5)
    assert.ok(r.state.events.slice(start).some(e => e.type === 'resource.moved' && e.reason === 'discard' && e.resources.wood === 2))
  })

  it('is not offered when Pine Forest forbids discarding the excess wood', () => {
    const { r } = harvest(7, 'F075_PineForest')
    assert.ok(!offer(r), JSON.stringify(r.interaction))
    assert.equal(r.state.players[0]!.resources.wood, 7)
  })

  it('is still offered with exactly 5 wood under Pine Forest, since nothing is discarded', () => {
    const { r } = harvest(5, 'F075_PineForest')
    assert.ok(offer(r), JSON.stringify(r.interaction))
  })
})
