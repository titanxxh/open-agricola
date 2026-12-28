import { describe, expect, it, afterEach } from 'vitest'
import { GameSession, type SessionResponse } from '../game/authoritative-session'
import { setWorkersAtHome } from '../../shared/domain/player'
import { stabilizeRandomHands } from './_helpers/stabilize-random-hands'

import { D095_SiteManager } from '../../shared/cards/D/D095_SiteManager'
import '../../shared/cards/A/A085_Homekeeper'
import '../../shared/cards/B/B075_WoodWorkshop'
import '../../shared/cards/F/F140_Engineer'
import { occupations } from '../../shared/cards/_lookup'
import { assertRejectedUnchanged } from './_helpers/negative-rule-audit'
import * as audit45Site from './_helpers/audit/ae-negative-45-site'

const CARD_ID = 'D095_SiteManager'
const OTHER_OCCUPATION = 'A085_Homekeeper'
const FILLER = '__test_placeholder__'

if (!occupations.some((card) => card.id === CARD_ID)) occupations.push(D095_SiteManager)

type BuildingResources = {
  wood?: number
  clay?: number
  reed?: number
  stone?: number
  food?: number
}

const setup = (
  resources: BuildingResources = {},
  majorIds = ['Major_Fireplace1'],
) => {
  const session = new GameSession(6095, undefined, { playerCount: 2 })
  stabilizeRandomHands(session.state.players)
  const state = session.getState().state
  state.currentPlayerIndex = 0
  state.round = 5
  state.roundPhase = 'work'
  state.actionSpaces.forEach((space) => {
    space.takenBy = []
  })
  state.players.forEach((player) => {
    player.minorHand = [FILLER]
    player.occupationHand = [FILLER]
    player.minorPlayed = []
    player.occupationPlayed = []
    player.improvements = []
    player.cardStates = {}
    player.resources = {
      ...player.resources,
      wood: 0, clay: 0, reed: 0, stone: 0, food: 20, grain: 0, vegetable: 0,
      sheep: 0, boar: 0, cattle: 0, begging: 0,
    }
    setWorkersAtHome(state, player, 2)
  })
  const owner = state.players[0]!
  owner.occupationHand = [CARD_ID, OTHER_OCCUPATION]
  owner.resources = { ...owner.resources, ...resources }
  state.availableMajorImprovements = [...majorIds]
  session.loadState(state)
  return session
}

const playSiteManager = (session: GameSession) => {
  let response = session.takeAction(0, 'lessons')
  expect(response.ok, response.error).toBe(true)
  if (response.state.players[0]!.occupationHand.includes(CARD_ID)) {
    expect(response.interaction.stateId).toBe('wait')
    if (response.interaction.stateId !== 'wait') return response
    const option = response.interaction.request.options?.find((candidate) => candidate.value === CARD_ID)
    expect(option, JSON.stringify(response.interaction)).toBeDefined()
    response = session.resolveChoice(response.interaction.playerIndex, option!.value)
  }
  if (response.interaction.stateId === 'wait'
    && response.interaction.request.kind === 'select-trigger') {
    const trigger = response.interaction.request.options.find((candidate) => candidate.value === CARD_ID && !candidate.disabled)
    if (!trigger) return response
    expect(trigger, JSON.stringify(response.interaction)).toBeDefined()
    response = session.resolveChoice(response.interaction.playerIndex, trigger!.value)
  }
  expect(response.ok, response.error).toBe(true)
  return response
}

const enterImmediateMajorChoice = (session: GameSession, start: SessionResponse, majorId: string) => {
  let response = start
  for (let depth = 0; depth < 4; depth += 1) {
    if (response.state.players[0]!.improvements.includes(majorId)) return response
    if (response.interaction.stateId !== 'wait') return response
    if (response.interaction.promptKey === 'prompt.selectPayment') return response
    if (response.interaction.request.options?.some((option) => option.value === majorId)) return response
    const enter = response.interaction.request.options?.find((option) =>
      option.value !== '__skip__' && option.value !== 'cancel')
    expect(enter, JSON.stringify(response.interaction)).toBeDefined()
    if (!enter) return response
    response = session.resolveChoice(response.interaction.playerIndex, enter.value)
    expect(response.ok, response.error).toBe(true)
  }
  return response
}

const selectMajor = (session: GameSession, start: SessionResponse, majorId: string) => {
  const response = enterImmediateMajorChoice(session, start, majorId)
  if (response.state.players[0]!.improvements.includes(majorId)) return response
  if (response.interaction.stateId === 'wait'
    && response.interaction.promptKey === 'prompt.selectPayment') return response
  expect(response.interaction.stateId).toBe('wait')
  if (response.interaction.stateId !== 'wait') return response
  const major = response.interaction.request.options?.find((option) => option.value === majorId)
  expect(major, JSON.stringify(response.interaction)).toBeDefined()
  const selected = session.resolveChoice(response.interaction.playerIndex, major!.value)
  expect(selected.ok, selected.error).toBe(true)
  return selected
}

const choosePayment = (
  session: GameSession,
  start: SessionResponse,
  paid: Required<BuildingResources>,
) => {
  expect(start.interaction).toMatchObject({ stateId: 'wait', promptKey: 'prompt.selectPayment' })
  if (start.interaction.stateId !== 'wait') return start
  const payment = start.interaction.request.options?.find((option) => {
    const resources = option.labelParams?.resourcesPaid as BuildingResources | undefined
    return resources?.wood === paid.wood
      && resources?.clay === paid.clay
      && resources?.reed === paid.reed
      && resources?.stone === paid.stone
      && resources?.food === paid.food
  })
  expect(payment, JSON.stringify(start.interaction)).toBeDefined()
  const response = session.resolveChoice(start.interaction.playerIndex, payment!.value)
  expect(response.ok, response.error).toBe(true)
  return response
}

describe('D095 Site Manager parity', () => {
  it('D095 S1: playing Site Manager immediately offers a major improvement without a skip', () => {
    const response = playSiteManager(setup({ clay: 2 }))

    expect(response.state.players[0]!.occupationPlayed).toContain(CARD_ID)
    expect(response.interaction.stateId).toBe('wait')
    if (response.interaction.stateId !== 'wait') return
    expect(response.interaction.request.options?.some((option) => option.value === '__skip__')).toBe(false)
    expect(JSON.stringify(response.interaction)).toContain(CARD_ID)
  })

  it('D095 S2: the immediate major improvement cannot be declined', () => {
    const session = setup({ clay: 2 }, ['Major_Fireplace1', 'Major_Fireplace2'])
    const offered = playSiteManager(session)
    expect(offered.interaction.stateId).toBe('wait')

    assertRejectedUnchanged(session, () => session.resolveChoice(0, '__skip__'))
    const response = selectMajor(session, offered, 'Major_Fireplace2')
    expect(response.state.players[0]!.improvements).not.toContain('Major_Fireplace1')
  })

  it('D095 S2 unaffordable: Site Manager is played without an improvement when none can be paid', () => {
    const response = playSiteManager(setup({ clay: 0, food: 0 }))
    expect(response.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'confirm-next-player' } })
    expect(response.state.players[0]!.occupationPlayed).toContain(CARD_ID)
    expect(response.state.players[0]!.improvements).toEqual([])
  })

  it.each([
    ['F140_Engineer', 'occupationPlayed', 'Major_Fireplace1', { clay: 1, food: 1 }],
    ['B075_WoodWorkshop', 'minorPlayed', 'Major_Joinery', { wood: 1, stone: 2, food: 0 }],
  ] as const)('D095 S2 funded: %s adds the missing good before the build, so the build is still offered', (funder, zone, major, resources) => {
    const session = setup(resources, [major])
    session.state.players[0]![zone] = [funder]
    session.loadState(session.state)
    const response = selectMajor(session, playSiteManager(session), major)
    expect(response.state.players[0]!.improvements).toContain(major)
  })

  it('D095 S2 unfunded: a build that Wood Workshop cannot fund either may be skipped', () => {
    const session = setup({ food: 0 }, ['Major_Joinery'])
    session.state.players[0]!.minorPlayed = ['B075_WoodWorkshop']
    session.loadState(session.state)
    const offered = playSiteManager(session)
    expect(offered.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'choice' } })
    const response = session.resolveChoice(0, '__skip__')
    expect(response.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'confirm-next-player' } })
    expect(response.state.players[0]!.occupationPlayed).toContain(CARD_ID)
  })

  it('D095 S3: one food replaces one clay in the immediate Fireplace cost', () => {
    const session = setup({ clay: 1, food: 1 })
    const response = selectMajor(session, playSiteManager(session), 'Major_Fireplace1')

    expect(response.state.players[0]!.improvements).toContain('Major_Fireplace1')
    expect(response.state.players[0]!.resources).toMatchObject({ clay: 0, food: 0 })
  })

  it('D095 S4: the printed major-improvement cost remains selectable', () => {
    const session = setup({ clay: 2, food: 1 })
    let response = selectMajor(session, playSiteManager(session), 'Major_Fireplace1')
    response = choosePayment(session, response, { wood: 0, clay: 2, reed: 0, stone: 0, food: 0 })

    expect(response.state.players[0]!.improvements).toContain('Major_Fireplace1')
    expect(response.state.players[0]!.resources).toMatchObject({ clay: 0, food: 1 })
  })

  it('D095 S5: one food per building-resource type can replace both wood and stone', () => {
    const session = setup(
      { wood: 1, stone: 1, food: 2 }, ['Major_Fireplace1', 'Major_Joinery'],
    )
    const response = selectMajor(session, playSiteManager(session), 'Major_Joinery')

    expect(response.state.players[0]!.improvements).toContain('Major_Joinery')
    expect(response.state.players[0]!.resources).toMatchObject({ wood: 0, stone: 0, food: 0 })
  })

  it('D095 S6: with all resources available the player can replace only wood', () => {
    const session = setup(
      { wood: 2, stone: 2, food: 2 }, ['Major_Fireplace1', 'Major_Joinery'],
    )
    let response = selectMajor(session, playSiteManager(session), 'Major_Joinery')
    response = choosePayment(session, response, { wood: 1, clay: 0, reed: 0, stone: 2, food: 1 })

    expect(response.state.players[0]!.improvements).toContain('Major_Joinery')
    expect(response.state.players[0]!.resources).toMatchObject({ wood: 1, stone: 0, food: 1 })
  })

  it('D095 S7: two food cannot replace two clay of the same type', () => {
    const response = playSiteManager(setup({ clay: 0, food: 2 }))

    expect(response.state.players[0]!.improvements).not.toContain('Major_Fireplace1')
    expect(JSON.stringify(response.interaction)).not.toContain('Major_Fireplace1')
    expect(response.state.players[0]!.resources).toMatchObject({ clay: 0, food: 2 })
  })

  it('D095 S8: the replacement expires after the immediate improvement window', () => {
    const session = setup({ clay: 1, food: 1 })
    const state = session.getState().state
    const owner = state.players[0]!
    owner.occupationHand = [OTHER_OCCUPATION]
    owner.occupationPlayed = [CARD_ID]
    state.round = 14
    session.loadState(state)

    const response = session.takeAction(0, 'major-improvement')

    expect(response.ok).toBe(false)
    expect(response.error).toBe('space unavailable')
    expect(JSON.stringify(response.interaction)).not.toContain('Major_Fireplace1')
    expect(response.state.players[0]!.improvements).not.toContain('Major_Fireplace1')
    expect(response.state.players[0]!.resources).toMatchObject({ clay: 1, food: 1 })
  })
})

describe('ae-negative-45-site', () => {
  const { CARD_ID, OTHER_OCCUPATION, setup, playSiteManager, selectMajor, choosePayment, sessions, it, optionsOf, actorOf } = audit45Site
  afterEach(() => sessions.splice(0).forEach(session => session.dispose()))
  describe('D095 Site Manager parity', () => {
    it('D095 S1: playing Site Manager immediately offers a major improvement without a skip', () => {
      const response = playSiteManager(setup({ clay: 2 }))
      expect(response.state.players[0]!.occupationPlayed).toContain(CARD_ID)
      expect(response.interaction.stateId).toBe('wait')
      if (response.interaction.stateId !== 'wait')
        return
      expect(optionsOf(response)?.some((option) => option.value === '__skip__')).toBe(false)
      expect(JSON.stringify(response.interaction)).toContain(CARD_ID)
    })
    it('D095 S2: the immediate major improvement cannot be declined', () => {
      const session = setup({ clay: 2 })
      const offered = playSiteManager(session)
      expect(offered.interaction.stateId).toBe('wait')
      const rejected = session.resolveChoice(actorOf(offered), '__skip__')
      expect(rejected.ok).toBe(false)
      expect(rejected.interaction).toEqual(offered.interaction)
      expect(rejected.state.players[0]!.resources.clay).toBe(2)
    })
    it('D095 S3: one food replaces one clay in the immediate Fireplace cost', () => {
      const session = setup({ clay: 1, food: 1 })
      const response = selectMajor(session, playSiteManager(session), 'Major_Fireplace1')
      expect(response.state.players[0]!.improvements).toContain('Major_Fireplace1')
      expect(response.state.players[0]!.resources).toMatchObject({ clay: 0, food: 0 })
    })
    it('D095 S4: the printed major-improvement cost remains selectable', () => {
      const session = setup({ clay: 2, food: 1 })
      let response = selectMajor(session, playSiteManager(session), 'Major_Fireplace1')
      response = choosePayment(session, response, { wood: 0, clay: 2, reed: 0, stone: 0, food: 0 })
      expect(response.state.players[0]!.improvements).toContain('Major_Fireplace1')
      expect(response.state.players[0]!.resources).toMatchObject({ clay: 0, food: 1 })
    })
    it('D095 S5: one food per building-resource type can replace both wood and stone', () => {
      const session = setup({ wood: 1, stone: 1, food: 2 }, ['Major_Fireplace1', 'Major_Joinery'])
      const response = selectMajor(session, playSiteManager(session), 'Major_Joinery')
      expect(response.state.players[0]!.improvements).toContain('Major_Joinery')
      expect(response.state.players[0]!.resources).toMatchObject({ wood: 0, stone: 0, food: 0 })
    })
    it('D095 S6: with all resources available the player can replace only wood', () => {
      const session = setup({ wood: 2, stone: 2, food: 2 }, ['Major_Fireplace1', 'Major_Joinery'])
      let response = selectMajor(session, playSiteManager(session), 'Major_Joinery')
      response = choosePayment(session, response, { wood: 1, clay: 0, reed: 0, stone: 2, food: 1 })
      expect(response.state.players[0]!.improvements).toContain('Major_Joinery')
      expect(response.state.players[0]!.resources).toMatchObject({ wood: 1, stone: 0, food: 1 })
    })
    it('D095 S7: two food cannot replace two clay of the same type', () => {
      const response = playSiteManager(setup({ clay: 0, food: 2 }))
      expect(response.state.players[0]!.improvements).not.toContain('Major_Fireplace1')
      expect(JSON.stringify(response.interaction)).not.toContain('Major_Fireplace1')
      expect(response.state.players[0]!.resources).toMatchObject({ clay: 0, food: 2 })
    })
    it('D095 S8: the replacement expires after the immediate improvement window', () => {
      const session = setup({ clay: 1, food: 1 })
      const state = session.getState().state
      const owner = state.players[0]!
      owner.occupationHand = [OTHER_OCCUPATION]
      owner.occupationPlayed = [CARD_ID]
      state.round = 14
      session.loadState(state)
      const response = session.takeAction(0, 'major-improvement')
      expect(response.ok).toBe(false)
      expect(response.error).toBe('space unavailable')
      expect(JSON.stringify(response.interaction)).not.toContain('Major_Fireplace1')
      expect(response.state.players[0]!.improvements).not.toContain('Major_Fireplace1')
      expect(response.state.players[0]!.resources).toMatchObject({ clay: 1, food: 1 })
    })
  })
})
