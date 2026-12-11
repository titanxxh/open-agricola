import { withActiveRegistry } from '../../shared/cards/active-registry'
import { createOfficialCardRegistry } from '../../shared/cards/__tests__/card-environment'

import { describe, expect, it } from 'vitest'
import { getCardEffect } from '../../shared/cards/card-effects'
import { A003_PaperKnife_impl } from '../../shared/cards/A/A003_PaperKnife'
import { meetsCardPrerequisites } from '../../shared/cards/helpers/prerequisites'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { GameSession, type SessionResponse } from '../game/authoritative-session'
import { setWorkersAtHome, setActiveWorkerCount } from '../../shared/domain/player'

import '../../shared/cards/A/A003_PaperKnife'
import { A003_PaperKnife } from '../../shared/cards/A/A003_PaperKnife'
import '../../shared/cards/A/A116_WoodCutter'
import '../../shared/cards/A/A117_WoodCarrier'
import '../../shared/cards/A/A118_Treegardener'
import '../../shared/cards/A/A119_FirewoodCollector'
import '../../shared/cards/B/B149_OpenAirFarmer'
import type { ActionFlow } from '../../shared/contract/types'
import assert from 'node:assert/strict'
import { assertRejectedUnchanged } from './_helpers/negative-rule-audit'
import * as audit02Immediate from './_helpers/audit/ae-negative-02-immediate'
import { createPaperKnifeSelection, paperKnifeCandidates } from './_helpers/outcome-rehearsal-fixture'
import { createWorkSession, loadTestCardImpls } from './_helpers/session-fixtures'
import '../../shared/cards/D/D014_HammerCrusher'
import type { CustomCardData } from '../../shared/cards/session-card-context'
import type { CardImpl } from '../../shared/cards/registry'
import { rehydrateState, serializeSessionSnapshot } from '../../shared/session/serialization'

const CARD_ID = 'A003_PaperKnife'

const createPlayer = (id = 'p1'): PlayerState =>
  ({
    id, name: id, color: 'red',
    resources: {
      wood: 0, clay: 0, reed: 0, stone: 0, food: 0,
      grain: 0, vegetable: 0, sheep: 0, boar: 0, cattle: 0, begging: 0,
    },
    workers: [
      { id: '1', isActive: true, isNewborn: false },
      { id: '2', isActive: true, isNewborn: false },
      { id: '3', isActive: false, isNewborn: false },
      { id: '4', isActive: false, isNewborn: false },
      { id: '5', isActive: false, isNewborn: false },
    ],
    rooms: 2, houseType: 'wood' as const,
    fields: [], fences: 0, roomTiles: [{ row: 0, col: 0 }, { row: 1, col: 0 }],
    stableTiles: [],
    improvements: [], minorHand: [], minorPlayed: [],
    occupationHand: [], occupationPlayed: [],houseAnimals: {}, stableAnimals: {},
    pastures: [], fenceSegments: [],
    majorEffects: { wellRounds: 0 }, startPlayer: false,
    activeModifiers: [],
    cardStates: {},
  }) as unknown as PlayerState

const createState = (players: PlayerState[]): GameState =>
  ({
    round: 1, currentPlayerIndex: 0, players,
    actionSpaces: [], log: [],
    roundActionOrder: Array.from({ length: 14 }).map(() => null),
    gameSeed: 1, availableMajorImprovements: [],
    futureMeeples: [], pendingFutureMeeples: [],
    gameOver: false, workPhaseObtainedResources: {},
  }) as unknown as GameState

describe('A003_PaperKnife prerequisite', () => {
  it('registers "3 Occupations In Hand" as a custom prerequisite', () => {
    const ruleRegistry = createOfficialCardRegistry()
    const player = createPlayer('p1')
    player.occupationHand = []
    expect(withActiveRegistry(ruleRegistry, () => A003_PaperKnife_impl.prerequisiteCheck!(player))).toBe(false)

    player.occupationHand = ['A1', 'A2']
    expect(withActiveRegistry(ruleRegistry, () => A003_PaperKnife_impl.prerequisiteCheck!(player))).toBe(false)

    player.occupationHand = ['A1', 'A2', 'A3']
    expect(withActiveRegistry(ruleRegistry, () => A003_PaperKnife_impl.prerequisiteCheck!(player))).toBe(true)

    player.occupationHand = ['A1', 'A2', 'A3', 'A4']
    expect(withActiveRegistry(ruleRegistry, () => A003_PaperKnife_impl.prerequisiteCheck!(player))).toBe(true)
  })

  it('is enforced by meetsCardPrerequisites on the card definition', () => {
    const ruleRegistry = createOfficialCardRegistry()
    const player = createPlayer('p1')
    player.occupationHand = ['A009_SheepFarmer', 'A124_Knapper']
    expect(withActiveRegistry(ruleRegistry, () => meetsCardPrerequisites(player, A003_PaperKnife))).toBe(false)

    player.occupationHand.push('A027_OvenSite')
    expect(withActiveRegistry(ruleRegistry, () => meetsCardPrerequisites(player, A003_PaperKnife))).toBe(true)
  })
})

describe('A003_PaperKnife onBuy', () => {
  it('does nothing when fewer than 3 occupations in hand', () => {
    const ruleRegistry = createOfficialCardRegistry()
    const player = createPlayer('p1')
    player.occupationHand = ['A009_SheepFarmer', 'A124_Knapper']
    const state = createState([player])
    const effect = withActiveRegistry(ruleRegistry, () => getCardEffect(CARD_ID))
    expect(effect).toBeDefined()
    const flow = withActiveRegistry(ruleRegistry, () => effect!.onBuy!(state, player))
    expect(flow).toBeUndefined()
    expect(player.occupationHand).toEqual(['A009_SheepFarmer', 'A124_Knapper'])
    expect(player.occupationPlayed).toEqual([])
  })

  it('onBuy emits a selection leaf (occupation-hand, min=max=3) when ≥3 occupations in hand', () => {
    const ruleRegistry = createOfficialCardRegistry()
    const player = createPlayer('p1')
    player.occupationHand = ['A009_SheepFarmer', 'A124_Knapper', 'A027_OvenSite']
    const state = createState([player])
    const effect = withActiveRegistry(ruleRegistry, () => getCardEffect(CARD_ID))
    const flow = withActiveRegistry(ruleRegistry, () => effect!.onBuy!(state, player))
    expect(flow).toBeDefined()
    expect((flow as Extract<ActionFlow, { type: 'leaf' }>).type).toBe('leaf')
    expect((flow as Extract<ActionFlow, { type: 'leaf' }>).actionId).toBe('selection')

    expect(player.occupationPlayed).toHaveLength(0)
    expect(player.occupationHand).toHaveLength(3)

    const ctx = (flow as Extract<ActionFlow, { type: 'leaf' }>).actionContext
    expect(ctx.selectionKind).toBe('occupation-hand')
    expect(ctx.minSelections).toBe(3)
    expect(ctx.maxSelections).toBe(3)
    expect(ctx.selectableCards).toEqual(['A009_SheepFarmer', 'A124_Knapper', 'A027_OvenSite'])
  })

  it('does not consume any resources or mutate hand in onBuy', () => {
    const ruleRegistry = createOfficialCardRegistry()
    const player = createPlayer('p1')
    player.occupationHand = ['A009_SheepFarmer', 'A124_Knapper', 'A027_OvenSite']
    player.resources.food = 5
    const state = createState([player])
    const effect = withActiveRegistry(ruleRegistry, () => getCardEffect(CARD_ID))
    withActiveRegistry(ruleRegistry, () => effect!.onBuy!(state, player))
    expect(player.resources.food).toBe(5)
    expect(player.occupationHand).toHaveLength(3)
    expect(player.occupationPlayed).toHaveLength(0)
  })

  it('onBuy selectableCards snapshot matches occupation hand at call time', () => {
    const ruleRegistry = createOfficialCardRegistry()
    const a = createPlayer('p1')
    const b = createPlayer('p1')
    a.occupationHand = ['A009_SheepFarmer', 'A124_Knapper', 'A027_OvenSite']
    b.occupationHand = ['A009_SheepFarmer', 'A124_Knapper', 'A027_OvenSite']
    const stateA = createState([a])
    const stateB = createState([b])
    const effect = withActiveRegistry(ruleRegistry, () => getCardEffect(CARD_ID))!
    const flowA = withActiveRegistry(ruleRegistry, () => effect.onBuy!(stateA, a))
    const flowB = withActiveRegistry(ruleRegistry, () => effect.onBuy!(stateB, b))
    expect((flowA as Extract<ActionFlow, { type: 'leaf' }>).actionContext.selectableCards).toEqual(
      (flowB as Extract<ActionFlow, { type: 'leaf' }>).actionContext.selectableCards,
    )
  })
})

const SESSION_CARD_ID = 'A003_PaperKnife'
const OCC_A = 'A116_WoodCutter'
const OCC_B = 'A117_WoodCarrier'
const OCC_C = 'A118_Treegardener'
const OCC_D = 'A119_FirewoodCollector'
const OCC_BLOCKED = 'B149_OpenAirFarmer'
const HELPER_OCCUPATION = 'TEST_OptionalRenovator'
const HELPER_CARDS: CustomCardData[] = [{
  cardType: 'occupation',
  cardJson: { id: HELPER_OCCUPATION, name: 'Optional renovator', deck: 'CUSTOM', number: 0, desc: [] },
}]
const HELPER_IMPLS: Record<string, CardImpl> = {
  [HELPER_OCCUPATION]: {
    effect: {
      id: HELPER_OCCUPATION,
      onBuy: () => ({ type: 'leaf', actionId: 'renovate-house', optional: true, sourceCard: HELPER_OCCUPATION }),
    },
  },
}

const makeSession = (opts: { wood?: number; gameSeed?: number; occHand?: string[] } = {}) => {
  const { wood = 1, gameSeed = 42, occHand = [OCC_A, OCC_B, OCC_C, OCC_D] } = opts
  const session = new GameSession(gameSeed, undefined, { playerCount: 2 })
  const state = session.getState().state
  state.currentPlayerIndex = 0
  state.round = 1
  state.roundPhase = 'work'

  const p0 = state.players[0]!
  setActiveWorkerCount(p0, 2)
  setWorkersAtHome(state, p0, 2)
  p0.minorHand = [SESSION_CARD_ID]
  p0.occupationHand = [...occHand]
  p0.resources.wood = wood
  p0.resources.food = 3

  const p1 = state.players[1]!
  setActiveWorkerCount(p1, 2)
  setWorkersAtHome(state, p1, 2)
  p1.minorHand = ['__test_placeholder__']
  p1.occupationHand = ['__test_placeholder__']
  p1.resources.food = 5

  session.loadState(state)
  return session
}

const playA3 = (session: GameSession) => {
  const mpResp = session.takeAction(0, 'meeting-place')
  expect(mpResp.ok).toBe(true)
  expect(mpResp.interaction.stateId).toBe('wait')
  if (mpResp.interaction.stateId !== 'wait') return mpResp
  const improvementOption = mpResp.interaction.request.options?.find(
    (option) => option.value.startsWith('action-improvement-'),
  )
  let cardPrompt = mpResp
  if (improvementOption) {
    cardPrompt = session.resolveChoice(0, improvementOption.value)
    expect(cardPrompt.ok).toBe(true)
  }
  expect(cardPrompt.interaction.stateId).toBe('wait')
  if (cardPrompt.interaction.stateId !== 'wait') return cardPrompt
  if (cardPrompt.interaction.request.selection?.kind === 'occupation-hand') {
    return cardPrompt
  }
  const cardOption = cardPrompt.interaction.request.options?.find(
    (option) => option.value === SESSION_CARD_ID,
  )
  expect(cardOption).toBeDefined()
  return session.resolveChoice(0, cardOption!.value)
}

describe('A003_PaperKnife session-tier: flow', () => {
  it('rejects the random pick before the mandatory renovation can be guaranteed', ({ onTestFinished }) => {
    const cardIds = [...paperKnifeCandidates]
    const session = createPaperKnifeSelection()
    onTestFinished(() => session.dispose())
    const selection = session.getState()
    expect(selection.ok, selection.error).toBe(true)
    expect(selection.interaction).toMatchObject({
      stateId: 'wait', sourceCard: CARD_ID,
      request: { selection: { kind: 'occupation-hand', selectableCards: cardIds } },
    })
    const rngTick = selection.state.rngTick
    const eventCount = selection.state.events.length

    const rejected = session.commitSelectionChoice(0, { cardIds })
    expect(rejected.ok).toBe(false)
    expect(rejected.error).toBe('protectedObservationRejected')
    expect(rejected.state.rngTick).toBe(rngTick)
    expect(rejected.state.players[0]!.cardStates[CARD_ID]?.privateData?.pick).toBeUndefined()
    expect(rejected.privateEvents).toBeUndefined()
    expect(rejected.state.events.slice(eventCount)).toEqual([
      expect.objectContaining({ type: 'continuation.restored', reason: 'protectedObservationRejected' }),
    ])
    expect(rejected.scores).toEqual(selection.scores)
  })

  it('A003 S2: playing Paper Knife pays one wood, passes it left, and requires exactly three occupations', () => {
    const session = makeSession({ wood: 1 })

    const resp = playA3(session)

    expect(resp.ok).toBe(true)
    expect(resp.interaction.stateId).toBe('wait')

    const interaction = resp.interaction as Extract<InteractionState, { stateId: 'wait' }>
    expect(interaction.request.selection?.kind).toBe('occupation-hand')
    expect(interaction.request.selection?.selectableCards).toEqual([OCC_A, OCC_B, OCC_C, OCC_D])
    expect(interaction.request.selection?.minSelections).toBe(3)
    expect(interaction.request.selection?.maxSelections).toBe(3)

    expect(resp.interaction.stateId).toBe('wait')
    if (resp.interaction.stateId !== 'wait') return
    expect(resp.interaction.sourceCard).toBe(SESSION_CARD_ID)

    const p0 = resp.state.players[0]!
    expect(p0.minorHand).not.toContain(SESSION_CARD_ID)
    expect(p0.minorPlayed).not.toContain(SESSION_CARD_ID)
    expect(resp.state.players[1]!.minorHand).toContain(SESSION_CARD_ID)

    expect(p0.resources.wood).toBe(0)
  })

  it('A003 S3: accepting the revealed occupation plays exactly one selected card for free', () => {
    const session = makeSession({ wood: 1, gameSeed: 42 })

    const a3Resp = playA3(session)
    expect(a3Resp.interaction.stateId).toBe('wait')
    if (a3Resp.interaction.stateId !== 'wait') return

    const cardIds = [OCC_A, OCC_B, OCC_C]
    const commitResp = session.commitSelectionChoice(0, { cardIds })

    expect(commitResp.ok).toBe(true)

    expect(commitResp.interaction.stateId).toBe('wait')
    if (commitResp.interaction.stateId !== 'wait') return
    const p0 = commitResp.state.players[0]!
    const pick = p0.cardStates?.[SESSION_CARD_ID]?.privateData?.pick as string | undefined
    expect(pick).toBeDefined()
    const acceptOption = commitResp.interaction.request.options?.find((option) => option.value !== '__skip__')
    expect(acceptOption?.sourceCard).toBe(SESSION_CARD_ID)
    expect(commitResp.interaction.request.options?.some((option) => option.value === '__skip__')).toBe(true)
    expect(p0.occupationPlayed).toEqual([])
    expect(p0.occupationHand).toEqual([OCC_A, OCC_B, OCC_C, OCC_D])

    const acceptResp = session.resolveChoice(0, acceptOption!.value)
    expect(acceptResp.ok).toBe(true)
    const acceptedPlayer = acceptResp.state.players[0]!

    const playedFromSelection = [OCC_A, OCC_B, OCC_C].filter(id =>
      acceptedPlayer.occupationPlayed.includes(id)
    )
    expect(playedFromSelection).toHaveLength(1)

    const remaining = [OCC_A, OCC_B, OCC_C].filter(id => !acceptedPlayer.occupationPlayed.includes(id))
    expect(remaining).toHaveLength(2)
    for (const id of remaining) {
      expect(acceptedPlayer.occupationHand).toContain(id)
    }

    expect(acceptedPlayer.occupationHand).toContain(OCC_D)
    expect(acceptedPlayer.occupationPlayed).not.toContain(OCC_D)

    expect(acceptedPlayer.resources.food).toBe(3)
    expect(playedFromSelection).toContain(pick)
  })

  it.each([
    { cardIds: [OCC_A, OCC_A, OCC_A] },
    { cardIds: [OCC_A, OCC_B] },
    { cardIds: [OCC_A, OCC_B, '__not_in_hand__'] },
  ])('rejects an invalid occupation subset $cardIds atomically before randomness, then accepts a legal subset', ({ cardIds }) => {
    const session = makeSession({ wood: 1, gameSeed: 42 })
    const initial = playA3(session)
    const before = JSON.stringify(session.state)
    const beforeLogLength = session.state.log.length
    const pending = structuredClone(initial.interaction)
    const rejected = session.commitSelectionChoice(0, { cardIds })
    expect(rejected.ok).toBe(false)
    expect(JSON.stringify(session.state)).toBe(before)
    expect(rejected.interaction).toEqual(pending)
    expect(session.state.players[0]!.cardStates[SESSION_CARD_ID]?.privateData?.pick).toBeUndefined()

    const control = makeSession({ wood: 1, gameSeed: 42 })
    playA3(control)
    const valid = [OCC_A, OCC_B, OCC_C]
    const expected = control.commitSelectionChoice(0, { cardIds: valid })
    const response = session.commitSelectionChoice(0, { cardIds: valid })
    expect(response.ok, response.error).toBe(true)
    const pick = response.state.players[0]!.cardStates[SESSION_CARD_ID]?.privateData?.pick
    expect(pick).toBe(expected.state.players[0]!.cardStates[SESSION_CARD_ID]?.privateData?.pick)
    expect(valid).toContain(pick)
    expect(response.interaction.stateId).toBe('wait')
    const accept = response.interaction.request!.options!.find(option => option.value !== '__skip__')!
    const played = session.resolveChoice(0, accept.value)
    expect(played.ok, played.error).toBe(true)
    expect(played.state.players[0]!.occupationPlayed).toEqual([pick])
    expect(played.state.players[0]!.resources.food).toBe(3)
    expect(played.state.log.length).toBeGreaterThan(beforeLogLength)
  })

  it('A003 S4: declining the revealed occupation leaves every occupation in hand', () => {
    const session = makeSession({ wood: 1, gameSeed: 42 })
    const a3Resp = playA3(session)
    expect(a3Resp.interaction.stateId).toBe('wait')

    const resp = session.commitSelectionChoice(0, { cardIds: [OCC_A, OCC_B, OCC_C] })

    expect(resp.ok).toBe(true)
    const player = resp.state.players[0]!
    const pick = player.cardStates?.[SESSION_CARD_ID]?.privateData?.pick as string | undefined
    expect(pick).toBeDefined()
    expect(player.occupationPlayed).toEqual([])
    expect(player.occupationHand).toEqual([OCC_A, OCC_B, OCC_C, OCC_D])
    expect(player.resources.food).toBe(3)
    expect(resp.interaction.stateId).toBe('wait')
    if (resp.interaction.stateId !== 'wait') return
    expect(resp.interaction.request.options?.find((option) => option.value !== '__skip__')?.sourceCard).toBe(SESSION_CARD_ID)
    expect(resp.interaction.request.options?.some((option) => option.value === '__skip__')).toBe(true)

    const declined = session.resolveChoice(0, '__skip__')
    expect(declined.ok).toBe(true)
    expect(declined.state.players[0]!.occupationPlayed).toEqual([])
    expect(declined.state.players[0]!.occupationHand).toEqual([OCC_A, OCC_B, OCC_C, OCC_D])
    expect(declined.state.players[0]!.resources.food).toBe(3)
    for (const response of [resp, declined]) {
      expect(JSON.stringify(session.buildSyncPayload(response, [player.id]))).toContain(pick)
      for (const viewer of [response.state.players[1]!.id, null]) {
        const payload = JSON.stringify(session.buildSyncPayload(response, viewer === null ? [] : [viewer]))
        for (const cardId of [OCC_A, OCC_B, OCC_C, OCC_D]) expect(payload).not.toContain(cardId)
      }
    }
  })

  it('case 3: same gameSeed and same 3 committed always produce the same pick', () => {
    const session1 = makeSession({ gameSeed: 42 })
    const session2 = makeSession({ gameSeed: 42 })

    playA3(session1)
    playA3(session2)

    const cardIds = [OCC_A, OCC_B, OCC_C]
    const resp1 = session1.commitSelectionChoice(0, { cardIds })
    const resp2 = session2.commitSelectionChoice(0, { cardIds })

    expect(resp1.ok).toBe(true)
    expect(resp2.ok).toBe(true)

    const pick1 = resp1.state.players[0]!.cardStates?.[SESSION_CARD_ID]?.privateData?.pick
    const pick2 = resp2.state.players[0]!.cardStates?.[SESSION_CARD_ID]?.privateData?.pick

    expect(pick1).toBeDefined()
    expect(pick2).toBeDefined()
    expect(pick1).toBe(pick2)
  })

  it('A003 S5: undo is rejected after the random occupation has been revealed', () => {
    const session = makeSession({ wood: 1 })

    const a3Resp = playA3(session)
    expect(a3Resp.interaction.stateId).toBe('wait')
    if (a3Resp.interaction.stateId !== 'wait') return

    const commitResp = session.commitSelectionChoice(0, { cardIds: [OCC_A, OCC_B, OCC_C] })
    expect(commitResp.ok).toBe(true)

    const pick = commitResp.state.players[0]!.cardStates?.[SESSION_CARD_ID]?.privateData?.pick
    expect(pick).toBeDefined()

    const undoResp = session.undoStep()
    expect(undoResp.ok).toBe(false)
    expect(undoResp.error).toBe('cannot undo past boundary')

    const afterUndo = session.getState()
    const stateAfterUndo = afterUndo.state
    const pickAfter = stateAfterUndo.players[0]?.cardStates?.[SESSION_CARD_ID]?.privateData?.pick
    expect(pickAfter).toBe(pick)
    expect(stateAfterUndo.players[0]!.occupationHand).toEqual([OCC_A, OCC_B, OCC_C, OCC_D])
    expect(stateAfterUndo.players[0]!.occupationPlayed).toEqual([])
    expect(afterUndo.interaction).toEqual(commitResp.interaction)
  })

  it('skips the free play when the revealed B149 cannot remove three stables', ({ onTestFinished }) => {
    const selected = [OCC_BLOCKED, OCC_A, OCC_B]
    const live = createWorkSession({
      seed: 1,
      options: { playerCount: 4 },
      configure: (state) => {
        state.round = 1
        state.currentPlayerIndex = 0
        for (const space of state.actionSpaces) space.takenBy = []
        const player = state.players[0]!
        setActiveWorkerCount(player, 2)
        setWorkersAtHome(state, player, 2)
        player.minorHand = [SESSION_CARD_ID]
        player.occupationHand = [...selected]
        player.occupationPlayed = []
        player.minorPlayed = []
        player.improvements = []
        Object.assign(player.resources, { wood: 1, food: 5 })
        player.supplyTokensConsumed = { stable: 3 }
      },
    })
    onTestFinished(() => live.dispose())
    expect(playA3(live).interaction).toMatchObject({ stateId: 'wait', sourceCard: SESSION_CARD_ID })
    const revealed = live.commitSelectionChoice(0, { cardIds: selected })
    expect(revealed.ok, revealed.error).toBe(true)
    expect(revealed.state.players[0]!.cardStates[SESSION_CARD_ID]?.privateData?.pick).toBe(OCC_BLOCKED)
    expect(revealed.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'confirm-next-player' } })
    expect(revealed.state.players[0]!.occupationHand).toEqual(selected)
    expect(revealed.state.players[0]!.occupationPlayed).toEqual([])
    expect(revealed.state.players[0]!.supplyTokensConsumed?.stable).toBe(3)
  })

  it('leaves a designed block after the revealed occupation only through undoStep, back to the same choice', ({ onTestFinished }) => {
    const selected = [HELPER_OCCUPATION, OCC_A, OCC_B]
    const live = createWorkSession({
      seed: 1,
      options: { playerCount: 4 },
      customCards: HELPER_CARDS,
      cardImpls: HELPER_IMPLS,
      configure: (state) => {
        state.round = 1
        state.currentPlayerIndex = 0
        for (const space of state.actionSpaces) space.takenBy = []
        const player = state.players[0]!
        setActiveWorkerCount(player, 2)
        setWorkersAtHome(state, player, 2)
        player.minorHand = [SESSION_CARD_ID]
        player.occupationHand = [...selected]
        player.occupationPlayed = []
        player.minorPlayed = ['D014_HammerCrusher']
        player.improvements = []
        player.houseType = 'clay'
        player.rooms = 2
        player.roomTiles = [{ row: 1, col: 0 }, { row: 2, col: 0 }]
        Object.assign(player.resources, { wood: 1, food: 5, clay: 3, reed: 1, stone: 3 })
      },
    })
    onTestFinished(() => live.dispose())
    expect(playA3(live).interaction).toMatchObject({ stateId: 'wait', sourceCard: SESSION_CARD_ID })
    const offered = live.commitSelectionChoice(0, { cardIds: selected })
    expect(offered.ok, offered.error).toBe(true)
    expect(offered.state.pendingUndoBoundary).toBe(true)
    const optionsOf = (response: SessionResponse) => response.interaction.stateId === 'wait' && response.interaction.request.kind === 'choice'
      ? response.interaction.request.options.map((option) => option.value)
      : []
    const accept = (response: SessionResponse) => {
      const value = optionsOf(response).find((entry) => entry !== '__skip__')
      expect(value).toBeDefined()
      return value!
    }
    const play = accept(offered)
    const cardsAt = (response: SessionResponse) => ({
      hands: response.state.players.map(({ minorHand, occupationHand }) => ({ minorHand, occupationHand })),
      decks: response.state.ordinaryCardDecks,
      pick: response.state.players[0]!.cardStates[SESSION_CARD_ID]?.privateData?.pick,
    })
    const atChoice = structuredClone(cardsAt(offered))
    expect(atChoice.pick).toBe(HELPER_OCCUPATION)

    const blockAfterPlay = (session: GameSession) => {
      const played = session.resolveChoice(0, play)
      expect(played.ok, played.error).toBe(true)
      expect(played.interaction).toMatchObject({ stateId: 'wait', sourceCard: HELPER_OCCUPATION, request: { kind: 'choice' } })
      const renovating = session.resolveChoice(0, accept(played))
      expect(renovating.ok, renovating.error).toBe(true)
      const building = session.resolveChoice(0, accept(renovating))
      expect(building.ok, building.error).toBe(true)
      if (building.interaction.stateId !== 'wait' || building.interaction.request.kind !== 'farm-select') {
        throw new Error('expected room selection')
      }
      return session.commitSelectionChoice(0, { rooms: [building.interaction.request.farm.selectableTiles[0]!] })
    }

    const expectBlocked = (session: GameSession, blocked: SessionResponse) => {
      expect(blocked.ok, blocked.error).toBe(true)
      expect(blocked.interaction.stateId === 'wait' && blocked.interaction.request.kind).toBe('engine-blocked')
      expect(blocked.interaction.allowedCommands).toEqual(['undoStep'])
      expect(blocked.interaction.rejectedCommandKeys).toBeUndefined()
      expect(blocked.state.players[0]!.occupationPlayed).toEqual([HELPER_OCCUPATION])
      expect(blocked.state.players[0]).toMatchObject({ houseType: 'clay', rooms: 3, resources: { clay: 0, reed: 0, stone: 3 } })
      expect(session.createSessionPrivateCursor().provisionalContinuationScopes).toEqual([])
      expect(assertRejectedUnchanged(session, () => session.undoAction()).error).toBe('no action snapshot')
    }

    const undoToChoice = (session: GameSession) => {
      let response = session.getState()
      for (let step = 0; step < 4 && response.interaction.sourceCard !== SESSION_CARD_ID; step += 1) {
        response = session.undoStep()
        expect(response.ok, response.error).toBe(true)
      }
      return response
    }

    expectBlocked(live, blockAfterPlay(live))
    const session = loadTestCardImpls(new GameSession(
      rehydrateState(JSON.parse(JSON.stringify(live.withCtx(() => serializeSessionSnapshot(live.state, live))))),
      HELPER_CARDS,
    ), HELPER_IMPLS)
    onTestFinished(() => session.dispose())
    expectBlocked(session, session.getState())

    const back = undoToChoice(session)
    expect(back.interaction).toMatchObject({ stateId: 'wait', sourceCard: SESSION_CARD_ID, request: { kind: 'choice' } })
    expect(optionsOf(back)).toEqual(optionsOf(offered))
    expect(back.interaction.rejectedCommandKeys).toBeUndefined()
    expect(back.state.pendingUndoBoundary).toBe(true)
    expect(cardsAt(back)).toEqual(atChoice)
    expect(back.state.players[0]!.occupationPlayed).toEqual([])
    expect(back.state.players[0]).toMatchObject({ houseType: 'clay', rooms: 2, resources: { clay: 3, reed: 1, stone: 3 } })
    expect(assertRejectedUnchanged(session, () => session.undoStep()).error).toBe('cannot undo past boundary')
    expect(assertRejectedUnchanged(session, () => session.undoAction()).error).toBe('cannot undo past boundary')

    expectBlocked(session, blockAfterPlay(session))
    expect(undoToChoice(session).state.pendingUndoBoundary).toBe(true)
    expect(cardsAt(session.getState())).toEqual(atChoice)

    const skipped = session.resolveChoice(0, '__skip__')
    expect(skipped.ok, skipped.error).toBe(true)
    expect(skipped.state.players[0]!.occupationHand).toEqual(selected)
    expect(skipped.state.players[0]!.occupationPlayed).toEqual([])
  })

  it('A003 S1: fewer than three occupations rejects Paper Knife without polluting retry state', () => {
    const session = makeSession({ wood: 1, occHand: [OCC_A, OCC_B] })

    const blocked = session.takeAction(0, 'meeting-place')
    expect(blocked.ok).toBe(true)
    expect(blocked.interaction.stateId).toBe('wait')
    if (blocked.interaction.stateId !== 'wait') return
    expect(blocked.interaction.request.kind).toBe('confirm-next-player')
    expect(blocked.interaction.request.options ?? []).toEqual([])
    expect(blocked.state.players[0]!.minorHand).toContain(SESSION_CARD_ID)
    expect(blocked.state.players[1]!.minorHand).not.toContain(SESSION_CARD_ID)
    expect(blocked.state.players[0]!.resources.wood).toBe(1)

    const undone = session.undoStep()
    expect(undone.ok).toBe(true)
    const retryState = session.getState().state
    retryState.players[0]!.occupationHand.push(OCC_C)
    session.loadState(retryState)

    const retry = playA3(session)
    expect(retry.ok).toBe(true)
    expect(retry.interaction.stateId).toBe('wait')
    if (retry.interaction.stateId !== 'wait') return
    expect(retry.interaction.request.selection?.kind).toBe('occupation-hand')
  })

  it('case 6: the randomly picked occupation onBuy fires — A117 grants wood per improvement', () => {
    const session = makeSession({ wood: 1, gameSeed: 42 })
    const state = session.getState().state

    const p0 = state.players[0]!
    p0.occupationHand = [OCC_A, OCC_B, OCC_C, OCC_D]
    p0.minorHand = [SESSION_CARD_ID]
    p0.resources.wood = 1
    p0.minorPlayed = ['A010_WoodenShed']

    session.loadState(state)

    const a3Resp = playA3(session)
    expect(a3Resp.interaction.stateId).toBe('wait')
    if (a3Resp.interaction.stateId !== 'wait') return

    const woodAfterA3Pay = a3Resp.state.players[0]!.resources.wood

    const commitResp = session.commitSelectionChoice(0, { cardIds: [OCC_A, OCC_B, OCC_C] })
    expect(commitResp.ok).toBe(true)

    expect(commitResp.interaction.stateId).toBe('wait')
    if (commitResp.interaction.stateId !== 'wait') return
    const pick = commitResp.state.players[0]!.cardStates?.[SESSION_CARD_ID]?.privateData?.pick as string | undefined
    expect(pick).toBeDefined()
    const acceptOption = commitResp.interaction.request.options?.find((option) => option.value !== '__skip__')
    expect(acceptOption).toBeDefined()
    const acceptResp = session.resolveChoice(0, acceptOption!.value)
    expect(acceptResp.ok).toBe(true)
    const p0After = acceptResp.state.players[0]!
    expect(p0After.occupationPlayed).toContain(pick)

    if (pick === OCC_B) {
      expect(p0After.resources.wood).toBeGreaterThanOrEqual(woodAfterA3Pay + 1)
    }
  })

})

describe('ae-negative-02-immediate', () => {
  const { occupations, setup, play, accept } = audit02Immediate
  describe('negative audit 02 immediate effects', () => {
    it('A003 N1: Paper Knife must reject four occupations and legally play one selected card without food', () => {
        const session = setup('A003_PaperKnife', state => { state.players[0]!.resources.wood = 1 })
        play(session, 'A003_PaperKnife')
        const selected = occupations.slice(0, 3)
        assertRejectedUnchanged(session, () => session.commitSelectionChoice(0, { cardIds: occupations }))
        const selectedResponse = session.commitSelectionChoice(0, { cardIds: selected })
        const response = accept(session, selectedResponse)
        assert.equal(response.ok, true, response.error)
        const player = response.state.players[0]!
        assert.equal(player.occupationPlayed.length, 1)
        assert(selected.includes(player.occupationPlayed[0]!))
        assert(player.occupationHand.includes(occupations[3]!))
        assert.equal(player.occupationHand.length, 3)
        assert.equal(player.resources.food, 0)
        assert.equal(player.resources.wood, 0)
        assert(response.state.players[1]!.minorHand.includes('A003_PaperKnife'))
        assertRejectedUnchanged(session, () => session.commitSelectionChoice(0, { cardIds: selected }))
        session.dispose()
      })
    it('A003 N2: Paper Knife must reject selecting the same occupation three times', () => {
        const session = setup('A003_PaperKnife', state => { state.players[0]!.resources.wood = 1 })
        play(session, 'A003_PaperKnife')
        assertRejectedUnchanged(session, () => session.commitSelectionChoice(0, { cardIds: [occupations[0]!, occupations[0]!, occupations[0]!] }))
        assert.equal(session.commitSelectionChoice(0, { cardIds: occupations.slice(0, 3) }).ok, true)
        session.dispose()
      })
    it('A003 N3: Paper Knife must reject three occupations belonging to the other player', () => {
        const foreign = ['A117_WoodCarrier', 'B116_Shoreforester', 'C109_SchnappsDistiller']
        const session = setup('A003_PaperKnife', state => {
          state.players[0]!.resources.wood = 1
          state.players[1]!.occupationHand = [...foreign]
        })
        play(session, 'A003_PaperKnife')
        assertRejectedUnchanged(session, () => session.commitSelectionChoice(0, { cardIds: foreign }))
        assert.equal(session.commitSelectionChoice(0, { cardIds: occupations.slice(0, 3) }).ok, true)
        session.dispose()
      })
  })
})
