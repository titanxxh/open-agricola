import { CardRegistry as TestCardRegistry } from '../../shared/cards/registry'
import { withActiveRegistry } from '../../shared/cards/active-registry'
import { createOfficialCardRegistry } from '../../shared/cards/__tests__/card-environment'
import { describe, expect, it, afterEach, onTestFinished } from 'vitest'
import { createWorkSession } from './_helpers/session-fixtures'
import { getChoiceOptions } from './_helpers/session-assertions'
import { confirmNextPlayer } from './_helpers/pending-confirms'
import { resolveNonSkipChoice } from './_helpers/trigger-select'
import { GameSession } from '../game/authoritative-session'
import { executeCardListener, getRegisteredCardListeners, type CardListenerContext } from '../../shared/cards/card-listeners'
import { playImprovement } from '../../shared/actions/effects/improvement'
import type { DraftGameEvent } from '../../shared/contract/events'
import type { ActionExecutionResult, ActionSpace, GameState, PlayerState } from '../../shared/contract/types'
import { setWorkersAtHome } from '../../shared/domain/player'
import { takeMajorImprovementFromSupply } from '../../shared/cards/major/supply'

import '../../shared/cards/A/A041_VegetableSlicer'
import '../../shared/cards/A/A060_OrientalFireplace'
import assert from 'node:assert/strict'
import { assertRejectedUnchanged, assertUndoRestored, undoRuleSnapshot } from './_helpers/negative-rule-audit'
import * as audit07Spaces from './_helpers/audit/ae-negative-07-spaces'

const CARD_ID = 'A041_VegetableSlicer'
const FIREPLACE_ID = 'Major_Fireplace1'
const COOKING_HEARTH_ID = 'Major_CookingHearth1'
const FIREPLACE3_ID = 'Major_Fireplace3'
const COOKING_HEARTH3_ID = 'Major_CookingHearth3'
const ORIENTAL_FIREPLACE_ID = 'A060_OrientalFireplace'
const FIXED_HANDS = [
  { occupation: 'A116_WoodCutter', minor: 'A004_Baseboards' },
  { occupation: 'B116_Shoreforester', minor: 'B003_Moonshine' },
]

const createPlayer = (): PlayerState =>
  ({
    id: 'p1',
    name: 'P1',
    color: 'red',
    resources: {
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
    },
    workers: [
      { id: '1', isActive: true, isNewborn: false },
      { id: '2', isActive: true, isNewborn: false },
      { id: '3', isActive: false, isNewborn: false },
      { id: '4', isActive: false, isNewborn: false },
      { id: '5', isActive: false, isNewborn: false },
    ],
    rooms: 2,
    houseType: 'wood',
    fields: [],
    fences: 0,
    roomTiles: [],
    stableTiles: [],
    improvements: [],
    minorHand: [],
    minorPlayed: [],
    occupationHand: [],
    occupationPlayed: [],houseAnimals: {},
    stableAnimals: {},
    pastures: [],
    fenceSegments: [],
    majorEffects: { wellRounds: 0 },
    startPlayer: false,
    activeModifiers: [],
    cardStates: {},
  }) as PlayerState

const createState = (player: PlayerState): GameState =>
  ({
    round: 1,
    currentPlayerIndex: 0,
    players: [player],
    actionSpaces: [],
    log: [],
    roundActionOrder: [],
    gameSeed: 1,
    availableMajorImprovements: [COOKING_HEARTH_ID],
    futureMeeples: [],
    pendingFutureMeeples: [],
    gameOver: false,
    workPhaseObtainedResources: {},
  }) as GameState

const createSpace = (id: string): ActionSpace =>
  ({
    id,
    nameKey: `actions.${id}.name`,
    descriptionKey: `actions.${id}.description`,
    roundAvailable: 1,
    gainPerRound: {},
    canBeExecutedByPlayer: () => true,
    execute: () => ({ type: 'ok' }),
    resources: {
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
    },
    takenBy: [],
  }) as ActionSpace

const findListener = (ruleOwner: TestCardRegistry, id: string) =>
  {
  const lookupRule1 = () => getRegisteredCardListeners().find((listener) => listener.id === id)
  return withActiveRegistry(ruleOwner, lookupRule1)
}

const playedMajor = (
  cardId = COOKING_HEARTH_ID,
  returnedCardId?: string,
): DraftGameEvent<'card.played'> => ({
  type: 'card.played',
  cardId,
  cardType: 'major',
  payment: { resources: {}, returnedCardId },
})

const paidForImprovement = (
  returnedCardId?: string,
): DraftGameEvent<'resource.paid'> => ({
  type: 'resource.paid',
  resources: {},
  paymentFor: 'major-improvement',
  ...(returnedCardId ? { returnedCardId } : {}),
})

describe('A041_VegetableSlicer improvement listener', () => {
  it('A041 S2: returning a major Fireplace for a Cooking Hearth grants two wood and one vegetable', () => {
    const session = new GameSession(1)
    const state = session.getState().state
    state.players = state.players.slice(0, 2)
    state.currentPlayerIndex = 0
    state.roundPhase = 'work'
    state.availableMajorImprovements = [COOKING_HEARTH_ID]

    const player = state.players[0]!
    setWorkersAtHome(state, player, 1)
    player.minorPlayed.push(CARD_ID)
    player.improvements = [FIREPLACE_ID]
    player.resources = {
      ...player.resources,
      wood: 0,
      clay: 0,
      reed: 0,
      stone: 0,
      food: 0,
      grain: 0,
      vegetable: 0,
    }
    player.minorHand = [FIXED_HANDS[0]!.minor]
    player.occupationHand = [FIXED_HANDS[0]!.occupation]

    state.players[1]!.minorHand = [FIXED_HANDS[1]!.minor]
    state.players[1]!.occupationHand = [FIXED_HANDS[1]!.occupation]
    session.loadState(state)

    const resp = session.takeAction(0, 'major-improvement')

    expect(resp.ok).toBe(true)
    expect(resp.interaction.stateId).toBe('wait')
    expect(resp.state.players[0]!.improvements).toContain(COOKING_HEARTH_ID)
    expect(resp.state.players[0]!.improvements).not.toContain(FIREPLACE_ID)
    expect(resp.state.players[0]!.resources.wood).toBe(2)
    expect(resp.state.players[0]!.resources.vegetable).toBe(1)
    expect(resp.state.events).toEqual(expect.arrayContaining([
      expect.objectContaining({
        type: 'resource.paid',
        paymentFor: 'major-improvement',
        returnedCardId: FIREPLACE_ID,
      }),
      expect.objectContaining({
        type: 'card.played',
        cardId: COOKING_HEARTH_ID,
        cardType: 'major',
      }),
      expect.objectContaining({
        type: 'card.triggered',
        cardId: CARD_ID,
      }),
      expect.objectContaining({
        type: 'resource.moved',
        from: expect.objectContaining({ kind: 'card', cardId: CARD_ID }),
        to: expect.objectContaining({ kind: 'player', playerId: player.id }),
        resources: expect.objectContaining({ wood: 2, vegetable: 1 }),
      }),
    ]))
  })

  it('gains 2 wood and 1 vegetable when Fireplace becomes Cooking Hearth', () => {
    const ruleRegistry = createOfficialCardRegistry()
    const listener = findListener(ruleRegistry, 'A41-vegetable-slicer-after-improvement')
    expect(listener).toBeDefined()

    const player = createPlayer()
    player.minorPlayed = [CARD_ID]
    player.improvements = [FIREPLACE_ID]

    const state = createState(player)
    const result = withActiveRegistry(ruleRegistry, () => playImprovement(state, player, `major:${COOKING_HEARTH_ID}`, 'any'))

    expect(result.type).toBe('ok')
    const actionEvents = [paidForImprovement(FIREPLACE_ID), playedMajor(COOKING_HEARTH_ID, FIREPLACE_ID)]
    const hookResult = withActiveRegistry(ruleRegistry, () => executeCardListener(listener!, {
      state,
      player,
      space: createSpace('improvement'),
      actionId: 'improvement',
      phase: 'after',
      choice: `major:${COOKING_HEARTH_ID}`,
      result: { type: 'ok' },
      transactionEvents: actionEvents,
      actionEvents,
    } as unknown as CardListenerContext))

    expect(player.improvements).toContain(COOKING_HEARTH_ID)
    expect(player.improvements).not.toContain(FIREPLACE_ID)
    expect(hookResult?.flow).toMatchObject({
      type: 'leaf',
      actionId: 'gain',
      sourceCard: CARD_ID,
      params: { wood: 2, vegetable: 1 },
    })
  })

  it('gains 2 wood and 1 vegetable when duplicate Fireplace becomes duplicate Cooking Hearth', () => {
    const ruleRegistry = createOfficialCardRegistry()
    const listener = findListener(ruleRegistry, 'A41-vegetable-slicer-after-improvement')
    expect(listener).toBeDefined()

    const player = createPlayer()
    player.minorPlayed = [CARD_ID]
    player.improvements = [FIREPLACE3_ID]

    const state = createState(player)
    const actionEvents = [paidForImprovement(FIREPLACE3_ID), playedMajor(COOKING_HEARTH3_ID, FIREPLACE3_ID)]
    const hookResult = withActiveRegistry(ruleRegistry, () => executeCardListener(listener!, {
      state,
      player,
      space: createSpace('improvement'),
      actionId: 'improvement',
      phase: 'after',
      choice: `major:${COOKING_HEARTH3_ID}`,
      result: { type: 'ok' },
      transactionEvents: actionEvents,
      actionEvents,
    } as unknown as CardListenerContext))

    expect(hookResult?.flow).toMatchObject({
      type: 'leaf',
      actionId: 'gain',
      sourceCard: CARD_ID,
      params: { wood: 2, vegetable: 1 },
    })
  })

  it('does not trigger on a pure clay Cooking Hearth purchase', () => {
    const ruleRegistry = createOfficialCardRegistry()
    const listener = findListener(ruleRegistry, 'A41-vegetable-slicer-after-improvement')
    expect(listener).toBeDefined()

    const player = createPlayer()
    player.minorPlayed = [CARD_ID]
    player.resources.clay = 4

    const state = createState(player)
    const result = withActiveRegistry(ruleRegistry, () => playImprovement(state, player, `major:${COOKING_HEARTH_ID}`, 'any'))

    expect(result.type).toBe('ok')
    const actionEvents = [paidForImprovement(), playedMajor()]
    const hookResult = withActiveRegistry(ruleRegistry, () => executeCardListener(listener!, {
      state,
      player,
      space: createSpace('improvement'),
      actionId: 'improvement',
      phase: 'after',
      choice: `major:${COOKING_HEARTH_ID}`,
      result,
      transactionEvents: actionEvents,
      actionEvents,
    } as unknown as CardListenerContext))

    expect(player.improvements).toContain(COOKING_HEARTH_ID)
    expect(hookResult).toBeUndefined()
  })

  it('ignores legacy improvementPayment extraData when returned-card event is missing', () => {
    const ruleRegistry = createOfficialCardRegistry()
    const listener = findListener(ruleRegistry, 'A41-vegetable-slicer-after-improvement')
    expect(listener).toBeDefined()

    const player = createPlayer()
    player.minorPlayed = [CARD_ID]
    const state = createState(player)
    const actionEvents = [playedMajor()]
    const result = {
      type: 'ok',
      extraData: {
        improvementPayment: {
          improvementId: COOKING_HEARTH_ID,
          returnedCardId: FIREPLACE_ID,
        },
      },
    } as ActionExecutionResult

    const hookResult = withActiveRegistry(ruleRegistry, () => executeCardListener(listener!, {
      state,
      player,
      space: createSpace('improvement'),
      actionId: 'improvement',
      phase: 'after',
      choice: `major:${COOKING_HEARTH_ID}`,
      result,
      transactionEvents: actionEvents,
      actionEvents,
    } as unknown as CardListenerContext))

    expect(hookResult).toBeUndefined()
  })
})

const improvementSession = ({ fireplace, clay = 0, revealCookhouseUnder }: {
  fireplace?: string
  clay?: number
  revealCookhouseUnder?: string
}) => {
  const session = createWorkSession({
    seed: 41,
    options: { enableFarmersOfTheMoor: !!revealCookhouseUnder },
    configure(state) {
      state.round = 5
      const owner = state.players[0]!
      owner.minorPlayed = [CARD_ID]
      Object.assign(owner.resources, { wood: 0, clay, vegetable: 0 })
      if (fireplace === ORIENTAL_FIREPLACE_ID) owner.minorPlayed.push(fireplace)
      else if (fireplace) {
        takeMajorImprovementFromSupply(state, fireplace)
        owner.improvements = [fireplace]
      }
      if (revealCookhouseUnder) {
        takeMajorImprovementFromSupply(state, revealCookhouseUnder)
        state.players[1]!.improvements = [revealCookhouseUnder]
      }
    },
  })
  onTestFinished(() => session.dispose())
  return session
}

const playA41 = () => {
  const session = new GameSession(41, undefined, { playerCount: 2 })
  const state = session.getState().state
  state.currentPlayerIndex = 0
  state.roundPhase = 'work'
  state.players.forEach((player, index) => {
    setWorkersAtHome(state, player, 1)
    player.minorHand = [FIXED_HANDS[index]!.minor]
    player.occupationHand = [FIXED_HANDS[index]!.occupation]
  })
  state.players[0]!.minorHand = [CARD_ID]
  state.players[0]!.resources.wood = 1
  state.players[0]!.resources.vegetable = 0
  session.loadState(state)

  let resp = session.takeAction(0, 'meeting-place')
  expect(resp.ok).toBe(true)
  if (resp.interaction.stateId !== 'wait') return resp
  const improvementOption = resp.interaction.request.options?.find((option) => option.value.startsWith('action-improvement-'))
  if (improvementOption) resp = session.resolveChoice(0, improvementOption.value)
  if (resp.state.players[0]!.minorPlayed.includes(CARD_ID)) return resp
  expect(resp.interaction.stateId).toBe('wait')
  if (resp.interaction.stateId !== 'wait') return resp
  const cardOption = resp.interaction.request.options?.find((option) => option.value === CARD_ID)
  expect(cardOption).toBeDefined()
  return session.resolveChoice(0, cardOption!.value)
}

const buyCookingHearth = (session: GameSession) => {
  const resp = session.takeAction(0, 'major-improvement')
  if (resp.state.players[0]!.improvements.includes(COOKING_HEARTH_ID)) return resp
  expect(resp.interaction.stateId).toBe('wait')
  if (resp.interaction.stateId !== 'wait') return resp
  const option = resp.interaction.request.options?.find((entry) => entry.value === COOKING_HEARTH_ID)
  expect(option).toBeDefined()
  return session.resolveChoice(0, option!.value)
}

describe('A041 parity batch-02 characterization', () => {
  it('A041 S1: playing Vegetable Slicer costs one wood and grants no retroactive reward', () => {
    const resp = playA41()

    expect(resp.ok).toBe(true)
    expect(resp.state.players[0]!.minorPlayed).toContain(CARD_ID)
    expect(resp.state.players[0]!.resources.wood).toBe(0)
    expect(resp.state.players[0]!.resources.vegetable).toBe(0)
  })

  it('rewards returning Witches’ Dance Floor as the Fireplace, only on the upgrade', () => {
    const floor = 'D025_WitchesDanceFloor'
    const session = createWorkSession({
      configure(state) {
        state.round = 5
        state.roundActionOrder[0] = 'major-improvement'
        const owner = state.players[0]!
        owner.minorPlayed = [CARD_ID]
        owner.minorHand = [floor]
        Object.assign(owner.resources, { wood: 0, clay: 0, vegetable: 0 })
      },
    })
    onTestFinished(() => session.dispose())
    const played = resolveNonSkipChoice(session, session.takeAction(0, 'meeting-place'))
    expect(played.state.players[0]).toMatchObject({
      minorPlayed: [CARD_ID, floor], resources: { wood: 0, vegetable: 0 },
    })
    expect(confirmNextPlayer(session).ok).toBe(true)
    expect(session.takeAction(1, 'day-laborer').ok).toBe(true)
    expect(confirmNextPlayer(session).ok).toBe(true)
    const upgraded = buyCookingHearth(session)
    expect(upgraded.ok, upgraded.error).toBe(true)
    expect(upgraded.state.events).toContainEqual(expect.objectContaining({
      type: 'resource.paid', returnedCardId: floor,
    }))
    expect(upgraded.state.players[0]).toMatchObject({
      improvements: [COOKING_HEARTH_ID], minorPlayed: [CARD_ID], resources: { wood: 2, vegetable: 1 },
    })
  })

  it('A041 S3: buying a Cooking Hearth with clay grants no Vegetable Slicer reward', () => {
    const resp = buyCookingHearth(improvementSession({ clay: 4 }))

    expect(resp.ok).toBe(true)
    expect(resp.state.players[0]!.improvements).toContain(COOKING_HEARTH_ID)
    expect(resp.state.players[0]!.resources).toMatchObject({ clay: 0, wood: 0, vegetable: 0 })
  })

  it('A041 S4: returning Oriental Fireplace for a Cooking Hearth grants two wood and one vegetable', () => {
    const resp = buyCookingHearth(improvementSession({ fireplace: ORIENTAL_FIREPLACE_ID }))

    expect(resp.ok).toBe(true)
    expect(resp.state.players[0]!.improvements).toContain(COOKING_HEARTH_ID)
    expect(resp.state.players[0]!.minorPlayed).not.toContain(ORIENTAL_FIREPLACE_ID)
    expect(resp.state.players[0]!.resources).toMatchObject({ wood: 2, vegetable: 1 })
  })

  it('gives no reward when the owner keeps Oriental Fireplace and pays four clay', () => {
    const session = improvementSession({ fireplace: ORIENTAL_FIREPLACE_ID, clay: 4 })
    const payment = buyCookingHearth(session)
    const clay = getChoiceOptions(payment).find(option =>
      option.effectPreview?.kind === 'payment' && option.effectPreview.resourcesPaid?.clay === 4,
    )
    expect(clay).toBeDefined()
    const bought = session.resolveChoice(0, clay!.value)
    expect(bought.ok, bought.error).toBe(true)
    expect(bought.state.players[0]).toMatchObject({
      improvements: [COOKING_HEARTH_ID],
      minorPlayed: [CARD_ID, ORIENTAL_FIREPLACE_ID],
      resources: { clay: 0, wood: 0, vegetable: 0 },
    })
  })

  it.each([
    ['Major_Moor_Cookhouse1', COOKING_HEARTH_ID, FIREPLACE_ID],
    ['Major_Moor_Cookhouse2', 'Major_CookingHearth2', ORIENTAL_FIREPLACE_ID],
  ])('gives no reward for building %s after %s is taken, even when returning %s', (cookhouse, hearth, returned) => {
    const session = improvementSession({ fireplace: returned, revealCookhouseUnder: hearth })
    const offer = session.takeAction(0, 'major-improvement')
    expect(getChoiceOptions(offer).map(option => option.value)).toContain(cookhouse)
    const bought = session.resolveChoice(0, cookhouse)
    expect(bought.ok, bought.error).toBe(true)
    expect(bought.state.events).toContainEqual(expect.objectContaining({
      type: 'card.played',
      cardId: cookhouse,
      payment: expect.objectContaining({ returnedCardId: returned }),
    }))
    expect(bought.state.players[0]).toMatchObject({
      improvements: [cookhouse], minorPlayed: [CARD_ID], resources: { wood: 0, vegetable: 0 },
    })
  })
})

describe('ae-negative-07-spaces', () => {
  const { A041, ORIENTAL, sessions, setup, turn, buy, denied, hearth, reward } = audit07Spaces
  afterEach(() => sessions.splice(0).forEach(s => s.dispose()))
  it('A041 N1 fee shortage rejects forged card and exact one wood buys no reward', () => {
    denied(setup({ card: A041, played: false }), A041); const r = buy(setup({ card: A041, played: false, resources: { wood: 1 } }), A041); reward(r, 0, 0)
  })
  it('A041 N2 actual major Fireplace return grants two wood one vegetable exactly once', () => {
    for (const n of [1, 2]) { const fireplace = `Major_Fireplace${n}`, target = `Major_CookingHearth${n}`; const s = setup({ card: A041, fireplace, hearth: target }); const r = hearth(s); assert.ok(r.state.players[0]!.improvements.includes(target)); assert.equal(r.state.players[0]!.improvements.includes(fireplace), false); assert.ok(r.state.availableMajorImprovements.includes(fireplace)); assert.ok(r.state.events.some(e => e.type === 'resource.paid' && e.returnedCardId === fireplace)); reward(r, 2, 1); assertRejectedUnchanged(s, () => s.resolveChoice(0, target)); reward(s.getState(), 2, 1) }
  })
  it('A041 N3 cash clay Hearth purchase grants no upgrade reward', () => {
    const s = setup({ card: A041, resources: { clay: 4 } }); const r = hearth(s); assert.ok(r.state.players[0]!.improvements.includes('Major_CookingHearth1')); assert.equal(r.state.players[0]!.resources.clay, 0); reward(r, 0, 0)
  })
  it('A041 N4 opponent actual Fireplace upgrade grants no holder reward', () => {
    const s = setup({ card: A041, opponentFireplace: 'Major_Fireplace2', hearth: 'Major_CookingHearth2' }); turn(s, 0, 'forest'); const r = hearth(s, 1); assert.ok(r.state.players[1]!.improvements.includes('Major_CookingHearth2')); assert.ok(r.state.availableMajorImprovements.includes('Major_Fireplace2')); reward(r, 3, 0); reward(r, 0, 0, 1)
  })
  it('A041 N5 undo restores Oriental Fireplace and retry awards the upgrade exactly once', () => {
    const session = setup({ card: A041, fireplace: ORIENTAL })
    const before = undoRuleSnapshot(session.getState())
    const upgraded = hearth(session)
    expect(upgraded.state.events).toContainEqual(expect.objectContaining({
      type: 'card.played',
      cardId: COOKING_HEARTH_ID,
      payment: expect.objectContaining({ returnedCardId: ORIENTAL }),
    }))
    reward(upgraded, 2, 1)
    assertUndoRestored(before, session.undoAction())
    const retried = hearth(session)
    expect(retried.state.players[0]!.minorPlayed).not.toContain(ORIENTAL)
    expect(retried.state.availableMajorImprovements).not.toContain(ORIENTAL)
    reward(retried, 2, 1)
  })
  it('A041 N6 real earlier upgrade is not retroactive and undo later return restores reward', () => {
    const past = setup({ card: A041, played: false, fireplace: 'Major_Fireplace1', resources: { wood: 1 } }); reward(hearth(past), 1, 0); turn(past, 1, 'forest'); reward(buy(past, A041), 0, 0)
    const s = setup({ card: A041, fireplace: 'Major_Fireplace1' }); const before = undoRuleSnapshot(s.getState()); reward(hearth(s), 2, 1); assertUndoRestored(before, s.undoAction()); const r = hearth(s); assert.equal(r.state.players[0]!.improvements.includes('Major_Fireplace1'), false); reward(r, 2, 1)
  })
})
