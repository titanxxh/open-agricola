import { describe, expect, it, afterEach } from 'vitest'
import { GameSession, type SessionResponse } from '../game/authoritative-session'
import { stabilizeRandomHands } from './_helpers/stabilize-random-hands'

import { setWorkersAtHome } from '../../shared/domain/player'
import '../../shared/cards/C/C112_Thresher'
import assert from 'node:assert/strict'
import * as audit48Crops from './_helpers/audit/ae-negative-48-crops'
import { revealRoundSpaces } from './_helpers/session-fixtures'

const setup = (options?: {
  withCard?: boolean
  grain?: number
  spaceId?: string
}) => {
  const session = new GameSession(42)
  stabilizeRandomHands(session.state.players)
  const state = session.getState().state
  state.players = state.players.slice(0, 2)
  state.currentPlayerIndex = 0
  state.round = 5

  const player = state.players[0]!
  setWorkersAtHome(state, player, 2)
  player.resources = {
    ...player.resources,
    grain: options?.grain ?? 3,
    vegetable: 2,
    food: 1,
  }
  player.fields = [
    { row: 0, col: 2, stacks: [] },
  ]

  if (options?.withCard ?? true) {
    player.occupationPlayed.push('C112_Thresher')
  }

  session.loadState(state)
  return session
}

const thresherOptionValues = (resp: SessionResponse) => {
  expect(resp.ok, resp.error).toBe(true)
  if (resp.interaction.stateId !== 'wait' || resp.interaction.request.kind !== 'choice') {
    throw new Error(`expected Thresher choice, got ${JSON.stringify(resp.interaction)}`)
  }
  expect(resp.interaction.sourceCard).toBe('C112_Thresher')
  const values = resp.interaction.request.options.map((option) => option.value)
  expect(values).toContain('__skip__')
  expect(values.filter((value) => value !== '__skip__')).toHaveLength(1)
  return values
}

describe('C112_Thresher session', () => {
  it('offers optional grain-to-food exchange before using grain-utilization', () => {
    const session = setup({ withCard: true, grain: 3 })
    const resp = session.takeAction(0, 'grain-utilization')
    thresherOptionValues(resp)
    expect(resp.state.players[0]!.resources).toMatchObject({ food: 1, grain: 3 })
  })

  it('exchange works: pay 1 food, gain 1 grain', () => {
    const session = setup({ withCard: true, grain: 3 })

    let resp = session.takeAction(0, 'grain-utilization')
    const exchange = thresherOptionValues(resp).find((value) => value !== '__skip__')!
    resp = session.resolveChoice(0, exchange)
    expect(resp.ok, resp.error).toBe(true)
    expect(resp.state.players[0]!.resources).toMatchObject({ food: 0, grain: 4 })
  })

  const takeGrainUtilizationWithFood = (food: number) => {
    const session = setup({ withCard: true, grain: 0 })
    const state = session.getState().state
    state.players[0]!.resources.food = food
    session.loadState(state)
    const resp = session.takeAction(0, 'grain-utilization')
    expect(resp.ok, resp.error).toBe(true)
    return resp
  }

  it('offers the exchange first on grain-utilization with 1 food, no grain and an empty field', () => {
    const resp = takeGrainUtilizationWithFood(1)
    expect(resp.interaction).toMatchObject({ stateId: 'wait', sourceCard: 'C112_Thresher', request: { kind: 'choice' } })
    expect(resp.state.players[0]!.resources).toMatchObject({ food: 1, grain: 0, vegetable: 2 })
  })

  it('does not offer exchange when player has no food', () => {
    const resp = takeGrainUtilizationWithFood(0)
    expect(resp.interaction.stateId).toBe('wait')
    if (resp.interaction.stateId !== 'wait') throw new Error('expected grain-utilization to wait')
    expect(resp.interaction.sourceCard).not.toBe('C112_Thresher')
    expect(resp.interaction.request).toMatchObject({
      kind: 'farm-select',
      farm: { farmType: 'sow', selectableFields: [{ tile: { row: 0, col: 2 }, allowedCrops: ['vegetable'] }] },
    })
    expect(JSON.stringify(resp.interaction)).not.toContain('C112_Thresher')
    expect(resp.state.players[0]!.resources).toMatchObject({ food: 0, grain: 0, vegetable: 2 })
  })

  it('does not offer exchange without the card', () => {
    const session = setup({ withCard: false, grain: 3 })
    const resp = session.takeAction(0, 'grain-utilization')
    expect(resp.ok, resp.error).toBe(true)
    expect(resp.interaction).toMatchObject({
      stateId: 'wait',
      request: { kind: 'farm-select', farm: { farmType: 'sow', selectableFields: [{ tile: { row: 0, col: 2 }, allowedCrops: ['grain', 'vegetable'] }] } },
    })
    expect(JSON.stringify(resp.interaction)).not.toContain('C112_Thresher')
    expect(resp.state.players[0]!.resources).toMatchObject({ food: 1, grain: 3 })
  })

  it('also triggers for farmland space', () => {
    const session = setup({ withCard: true, grain: 2 })
    const resp = session.takeAction(0, 'farmland')
    thresherOptionValues(resp)
    expect(resp.state.players[0]!.resources).toMatchObject({ food: 1, grain: 2 })
  })

  it('also triggers for cultivation space', () => {
    const session = setup({ withCard: true, grain: 2 })
    revealRoundSpaces(session.state, 'cultivation')
    session.loadState(session.state)
    const resp = session.takeAction(0, 'cultivation')
    thresherOptionValues(resp)
    expect(resp.state.players[0]!.resources).toMatchObject({ food: 1, grain: 2 })
  })

  it('grain-utilization is doable with 0 grain + 0 veg + 1+ food + empty field', () => {
    const session = setup({ withCard: true, grain: 0 })
    const state = session.getState().state
    state.players[0]!.resources.food = 2
    state.players[0]!.resources.vegetable = 0
    state.players[0]!.fields = [
      { row: 0, col: 2, stacks: [] } as never,
    ]
    session.loadState(state)

    let resp = session.takeAction(0, 'grain-utilization')
    const exchange = thresherOptionValues(resp).find((value) => value !== '__skip__')!
    resp = session.resolveChoice(0, exchange)
    expect(resp.ok, resp.error).toBe(true)
    expect(resp.state.players[0]!.resources).toMatchObject({ food: 1, grain: 1, vegetable: 0 })
    expect(resp.interaction).toMatchObject({
      stateId: 'wait',
      request: { kind: 'farm-select', farm: { farmType: 'sow', selectableFields: [{ tile: { row: 0, col: 2 }, allowedCrops: ['grain'] }] } },
    })
  })

  it('does not open a Sow on the spring space, where no grain can be bought', () => {
    const session = new GameSession(351, undefined, { playerCount: 2, enableThroughTheSeasons: true })
    const state = session.getState().state
    stabilizeRandomHands(state.players)
    state.currentPlayerIndex = 0
    state.roundPhase = 'work'
    state.throughTheSeasons = { startSeason: 'spring', currentSeason: 'spring' }
    const player = state.players[0]!
    setWorkersAtHome(state, player, 2)
    Object.assign(player.resources, { food: 5, grain: 0, vegetable: 0 })
    player.fields = [{ row: 0, col: 2, stacks: [] }]
    player.occupationPlayed = ['C112_Thresher']
    session.loadState(state)

    expect(session.getActionAvailability(0)['season-spring-animal-and-fruit']).toBeFalsy()
    expect(session.takeAction(0, 'season-spring-animal-and-fruit').ok).toBe(false)
  })

  it('does not offer Sow after the last grain is baked on grain-utilization', () => {
    const session = setup({ withCard: true, grain: 1 })
    const state = session.getState().state
    state.players[0]!.resources.vegetable = 0
    state.players[0]!.improvements = ['Major_Fireplace1']
    session.loadState(state)

    let resp = session.resolveChoice(0, session.takeAction(0, 'grain-utilization').interaction.stateId === 'wait' ? '__skip__' : '')
    const bake = resp.interaction.stateId === 'wait' ? resp.interaction.request.options?.find((option) => option.labelKey === 'actions.bake-bread.name') : undefined
    expect(bake).toBeDefined()
    resp = session.resolveChoice(0, bake!.value)
    for (let step = 0; step < 4 && resp.interaction.stateId === 'wait' && resp.interaction.request.options?.some((option) => option.value.includes('Fireplace')); step++) {
      resp = session.resolveChoice(0, resp.interaction.request.options.find((option) => option.value.includes('Fireplace'))!.value)
    }
    expect(resp.ok, resp.error).toBe(true)
    expect(resp.state.players[0]!.resources.grain).toBe(0)
    expect(resp.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'confirm-next-player' } })
  })

  it('keeps grain-utilization unavailable without the card or a completable child', () => {
    const session = setup({ withCard: false, grain: 0 })
    const state = session.getState().state
    state.players[0]!.resources.food = 2
    state.players[0]!.resources.vegetable = 0
    state.players[0]!.fields = [
      { row: 0, col: 2, stacks: [] } as never,
    ]
    session.loadState(state)

    expect(session.getActionAvailability(0)['grain-utilization']).toBe(false)
    expect(session.takeAction(0, 'grain-utilization').ok).toBe(false)
  })
})

describe('ae-negative-48-crops', () => {
  const { sessions, ok, save, setup, choose, source, finish, next, grainField, sow } = audit48Crops
  afterEach(() => sessions.splice(0).forEach(s => s.dispose()))
  it('C112 N1 actual Grain Utilization buys grain before sow and only one food is paid', () => { const s = setup('C112_Thresher', 14, state => { state.players[0]!.resources.food = 1; grainField(state, 0); }); let r = source(s, ok(s.takeAction(0, 'grain-utilization')), 'C112_Thresher'); r = choose(s, r, o => o.value !== '__skip__'); assert.equal(r.state.players[0]!.resources.food, 0); assert.equal(r.state.players[0]!.resources.grain, 1); r = sow(s, r); assert.equal(r.state.players[0]!.resources.grain, 0); assert.equal(r.state.players[0]!.fields[0]!.stacks[0]!.remaining, 3); save('C112-N1', r); })
  it('C112 N2 Farmland and Cultivation purchase is optional and exact one grain arrives before plowing', () => {
    for (const space of ['farmland', 'cultivation'])
      for (const accept of [true, false]) {
        const s = setup('C112_Thresher', 14, state => state.players[0]!.resources.food = 1)
        let r = source(s, ok(s.takeAction(0, space)), 'C112_Thresher')
        r = choose(s, r, o => accept ? o.value !== '__skip__' : o.value === '__skip__')
        assert.equal(r.state.players[0]!.resources.food, accept ? 0 : 1)
        assert.equal(r.state.players[0]!.resources.grain, accept ? 1 : 0)
        r = finish(s, r)
        assert.equal(r.state.players[0]!.fields.length, 1)
        save(`C112-N2-${space}-${accept}`, r)
      }
  })
  it('C112 N3 zero food unrelated Forest and actual opponent Farmland cannot create owner grain', () => {
    for (const mode of ['food', 'space', 'opponent']) {
      const s = setup('C112_Thresher', 14, state => {
        if (mode === 'food')
          state.players[0]!.resources.food = 0
      })
      let r = finish(s, ok(s.takeAction(0, mode === 'food' ? 'farmland' : 'forest')))
      if (mode === 'opponent') {
        next(s)
        r = finish(s, ok(s.takeAction(1, 'farmland')))
      }
      assert.equal(r.state.players[0]!.resources.grain, 0)
      save(`C112-N3-${mode}`, r)
    }
  })
})
