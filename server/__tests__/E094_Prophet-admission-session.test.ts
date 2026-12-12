import '../../shared/cards/A/A010_WoodenShed'
import '../../shared/cards/A/A116_WoodCutter'
import '../../shared/cards/D/D014_HammerCrusher'
import '../../shared/cards/D/D162_ClayFirer'
import '../../shared/cards/E/E094_Prophet'
import { afterEach, describe, expect, it } from 'vitest'
import type { PlayerState, Resource } from '../../shared/contract/types'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { assertRejectedUnchanged, assertUndoRestored, undoRuleSnapshot } from './_helpers/negative-rule-audit'
import { createWorkSession } from './_helpers/session-fixtures'
import { setWorkersAtHome } from '../../shared/domain/player'

const CARD_ID = 'E094_Prophet'
const OTHER_OCCUPATION = 'A116_WoodCutter'
const FILLER = '__test_placeholder__'
const sessions: GameSession[] = []

const setup = ({ house, resources = {}, occupations = [], minors = [], improvements = [], moor = false, hand = [CARD_ID, OTHER_OCCUPATION] }: {
  house: PlayerState['houseType']
  improvements?: string[]
  moor?: boolean
  hand?: string[]
  resources?: Partial<Resource>
  occupations?: string[]
  minors?: string[]
}) => {
  const session = createWorkSession({ seed: 2224, options: { playerCount: 2, ...(moor ? { enableFarmersOfTheMoor: true, allowIncompleteFarmersOfTheMoorMinorDeal: true } : {}) }, configure(state) {
    state.currentPlayerIndex = 0
    state.round = 8
    state.roundPhase = 'work'
    for (const player of state.players) {
      player.minorHand = [FILLER]
      player.occupationHand = [FILLER]
      setWorkersAtHome(state, player, 2)
    }
    const player = state.players[0]!
    player.houseType = house
    player.occupationHand = [...hand]
    player.occupationPlayed = [...occupations]
    player.minorPlayed = [...minors]
    player.improvements = [...improvements]
    player.resources = {
      ...player.resources, wood: 0, clay: 0, reed: 0, stone: 0, food: 5, grain: 0,
      vegetable: 0, sheep: 0, boar: 0, cattle: 0, ...resources,
    }
  } })
  sessions.push(session)
  return session
}

const actor = (response: SessionResponse) => {
  if (response.interaction.stateId !== 'wait') throw new Error(JSON.stringify(response.interaction))
  return response.interaction.playerIndex
}

const lessonsOptions = (session: GameSession) => {
  const response = session.takeAction(0, 'lessons')
  expect(response.ok, response.error).toBe(true)
  expect(response.interaction.stateId).toBe('wait')
  if (response.interaction.stateId !== 'wait' || response.interaction.request.kind !== 'choice') {
    throw new Error(JSON.stringify(response.interaction))
  }
  return { response, values: response.interaction.request.options.map((option) => option.value) }
}

const playProphet = (session: GameSession) => {
  const { response, values } = lessonsOptions(session)
  expect(values).toContain(CARD_ID)
  const played = session.resolveChoice(actor(response), CARD_ID)
  expect(played.ok, played.error).toBe(true)
  return played
}

const expectProphetRefused = (options: Parameters<typeof setup>[0]) => {
  const alone = setup({ ...options, hand: [CARD_ID] })
  assertRejectedUnchanged(alone, () => alone.takeAction(0, 'lessons'))
  const withOther = setup(options)
  const response = withOther.takeAction(0, 'lessons')
  expect(response.ok, response.error).toBe(true)
  expect(response.state.players[0]!.occupationPlayed).toContain(OTHER_OCCUPATION)
  expect(response.state.players[0]!.occupationPlayed).not.toContain(CARD_ID)
  expect(response.state.players[0]!.occupationHand).toEqual([CARD_ID])
}

const skipOptionalFence = (session: GameSession, response: SessionResponse) => {
  expect(response.interaction.stateId).toBe('wait')
  if (response.interaction.stateId !== 'wait') return response
  if (response.interaction.request.kind === 'confirm-next-player') return response
  if (response.interaction.request.kind === 'choice') {
    const skip = response.interaction.request.options.find((option) => option.value === '__skip__')
    expect(skip, JSON.stringify(response.interaction)).toBeDefined()
    return session.resolveChoice(actor(response), skip!.value)
  }
  expect(response.interaction.request.kind).toBe('farm-select')
  return session.commitSelectionChoice(actor(response), { cancel: true })
}

const expectEngineBlocked = (response: SessionResponse) => {
  expect(response.interaction.stateId).toBe('wait')
  if (response.interaction.stateId !== 'wait') return
  expect(response.interaction.request).toMatchObject({ kind: 'engine-blocked', actionId: 'renovate-house' })
}

describe('E094_Prophet admission', () => {
  afterEach(() => sessions.splice(0).forEach((session) => session.dispose()))

  it('cannot be played in a stone house', () => {
    expectProphetRefused({ house: 'stone', resources: { clay: 5, reed: 5, stone: 5, wood: 4 } })
  })

  it('cannot be played when the renovation cost is unaffordable and no other card is in play', () => {
    expectProphetRefused({ house: 'wood', resources: { clay: 1, reed: 1 } })
    expectProphetRefused({ house: 'clay', resources: { stone: 1, reed: 1 } })
  })

  it('cannot be played when a card blocks renovation, even with other cards in play', () => {
    expectProphetRefused({ house: 'wood', minors: ['A010_WoodenShed'], resources: { clay: 5, reed: 5, wood: 4 } })
  })

  it('is offered when a major improvement exchanges into renovation resources at any time', () => {
    const session = setup({ house: 'clay', moor: true, improvements: ['Major_Moor_BasketStall'], resources: { reed: 3 } })
    const { values } = lessonsOptions(session)
    expect(values).toContain(CARD_ID)
  })

  it('renovates a clay house to stone and then offers the optional fence build', () => {
    const session = setup({ house: 'clay', resources: { stone: 2, reed: 1, wood: 4 } })
    const played = playProphet(session)
    expect(played.state.players[0]!.houseType).toBe('stone')
    expect(played.state.players[0]!.resources).toMatchObject({ stone: 0, reed: 0, wood: 4 })
    expect(played.interaction.stateId).toBe('wait')
    if (played.interaction.stateId !== 'wait') return
    let pending = played
    if (pending.interaction.stateId === 'wait' && pending.interaction.request.kind === 'choice') {
      const build = pending.interaction.request.options.find((option) => option.value !== '__skip__')
      expect(build, JSON.stringify(pending.interaction)).toBeDefined()
      pending = session.resolveChoice(actor(pending), build!.value)
    }
    expect(pending.interaction.stateId === 'wait' && pending.interaction.request.kind).toBe('farm-select')
    const fence = session.commitSelectionChoice(actor(pending), {
      edges: ['H-0-2', 'H-1-2', 'V-0-2', 'V-0-3'],
      palisadeEdges: [],
    })
    expect(fence.ok, fence.error).toBe(true)
    expect(fence.state.players[0]!.fenceSegments).toHaveLength(4)
    expect(fence.state.players[0]!.resources.wood).toBe(0)
  })

  it('renovates a wood house to clay and the fence build may be declined', () => {
    const session = setup({ house: 'wood', resources: { clay: 2, reed: 1, wood: 4 } })
    const done = skipOptionalFence(session, playProphet(session))
    expect(done.ok, done.error).toBe(true)
    expect(done.state.players[0]!.houseType).toBe('clay')
    expect(done.state.players[0]!.fenceSegments).toHaveLength(0)
    expect(done.state.players[0]!.resources).toMatchObject({ clay: 0, reed: 0, wood: 4 })
  })

  it('is offered when only an anytime exchange makes the renovation affordable', () => {
    const session = setup({
      house: 'clay',
      occupations: ['D162_ClayFirer'],
      resources: { clay: 2, stone: 1, reed: 1 },
    })
    const { values } = lessonsOptions(session)
    expect(values).toContain(CARD_ID)
    expect(session.undoAction().ok).toBe(true)

    const idle = session.getState()
    const anytime = idle.interaction.anytimeActions.find((action) => action.actionId === 'exchange')
    expect(anytime, JSON.stringify(idle.interaction)).toBeDefined()
    const menu = session.takeAnytimeAction(0, anytime!.id)
    expect(menu.ok, menu.error).toBe(true)
    if (menu.interaction.stateId !== 'wait' || menu.interaction.request.kind !== 'choice') {
      throw new Error(JSON.stringify(menu.interaction))
    }
    const clayToStone = menu.interaction.request.options.find((option) =>
      option.sourceCard === 'D162_ClayFirer'
      && !!option.effectPreview
      && 'resourcesPaid' in option.effectPreview
      && option.effectPreview.resourcesPaid?.clay === 2)
    expect(clayToStone, JSON.stringify(menu.interaction)).toBeDefined()
    let exchanged = session.resolveChoice(actor(menu), clayToStone!.value)
    for (let step = 0; step < 4 && exchanged.interaction.stateId === 'wait'; step += 1) {
      const request = exchanged.interaction.request
      if (request.kind !== 'choice') break
      const finish = request.options.find((option) => ['confirm', 'done', '__skip__', 'continue'].includes(option.value))
      if (!finish) break
      exchanged = session.resolveChoice(actor(exchanged), finish.value)
    }
    expect(exchanged.state.players[0]!.resources).toMatchObject({ clay: 0, stone: 2, reed: 1 })

    const done = skipOptionalFence(session, playProphet(session))
    expect(done.ok, done.error).toBe(true)
    expect(done.state.players[0]!.houseType).toBe('stone')
    expect(done.state.players[0]!.resources).toMatchObject({ stone: 0, reed: 0 })
  })

  it('lets D014_HammerCrusher pay the missing reed before the stone renovation', () => {
    const session = setup({ house: 'clay', minors: ['D014_HammerCrusher'], resources: { stone: 2 } })
    let response = playProphet(session)
    if (response.interaction.stateId === 'wait' && response.interaction.request.kind === 'choice'
      && response.interaction.request.options.some((option) => option.value === '__skip__')
      && response.state.players[0]!.houseType === 'clay') {
      response = session.resolveChoice(actor(response), '__skip__')
    }
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.houseType).toBe('stone')
    expect(response.state.players[0]!.resources).toMatchObject({ clay: 2, reed: 0, stone: 0 })
  })

  it('lets a clay house short of stone through when another card is in play, and undo recovers the engine block', () => {
    const session = setup({ house: 'clay', occupations: [OTHER_OCCUPATION], resources: { stone: 1, reed: 1 }, hand: [CARD_ID] })
    const before = undoRuleSnapshot(session.getState())
    const response = session.takeAction(0, 'lessons')
    expect(response.ok, response.error).toBe(true)
    expectEngineBlocked(response)
    expect(response.state.players[0]!.occupationPlayed).toContain(CARD_ID)
    if (response.interaction.stateId === 'wait') {
      expect(response.interaction.allowedCommands).toEqual(expect.arrayContaining(['undoStep', 'undoAction']))
    }
    const undone = session.undoAction()
    expect(undone.ok, undone.error).toBe(true)
    assertUndoRestored(before, undone)
    expect(undone.state.players[0]!.occupationHand).toEqual([CARD_ID])
    expect(undone.state.players[0]!.houseType).toBe('clay')
  })

  it('leaves D014_HammerCrusher short of stone to the Session, which refuses the play unchanged', () => {
    const session = setup({ house: 'clay', minors: ['D014_HammerCrusher'], resources: { stone: 1 } })
    const { response, values } = lessonsOptions(session)
    expect(values).toContain(CARD_ID)
    const refused = session.resolveChoice(actor(response), CARD_ID)
    expect(refused.ok).toBe(false)
    const owner = refused.state.players[0]!
    expect(owner.occupationHand).toContain(CARD_ID)
    expect(owner.occupationPlayed).not.toContain(CARD_ID)
    expect(owner.houseType).toBe('clay')
    expect(owner.resources).toMatchObject({ stone: 1, clay: 0, reed: 0 })
  })
})
