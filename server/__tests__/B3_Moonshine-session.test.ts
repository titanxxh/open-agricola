import { describe, expect, it, afterEach } from 'vitest'
import { GameSession, type SessionResponse } from '../game/authoritative-session'
import { setWorkersAtHome, setActiveWorkerCount, workersAvailable } from '../../shared/domain/player'
import { stabilizeRandomHands } from './_helpers/stabilize-random-hands'
import { rehydrateState, serializeSessionSnapshot } from '../../shared/session/serialization'

import '../../shared/cards/B/B003_Moonshine'
import '../../shared/cards/A/A116_WoodCutter'
import '../../shared/cards/A/A117_WoodCarrier'
import '../../shared/cards/B/B149_OpenAirFarmer'
import '../../shared/cards/B/B154_SheepKeeper'
import '../../shared/cards/C/C165_GameCatcher'
import '../../shared/cards/D/D014_HammerCrusher'
import type { CustomCardData } from '../../shared/cards/session-card-context'
import type { CardImpl } from '../../shared/cards/registry'
import { createWorkSession, loadTestCardImpls } from './_helpers/session-fixtures'
import type { GameState, PlayerState } from '../../shared/contract/types'
import assert from 'node:assert/strict'
import { assertRejectedUnchanged } from './_helpers/negative-rule-audit'
import * as audit18Random from './_helpers/audit/ae-negative-18-random'

const CARD_ID = 'B003_Moonshine'
const OCC_A = 'A116_WoodCutter'
const OCC_B = 'A117_WoodCarrier'
const OCC_EXTRA_COST = 'B149_OpenAirFarmer'
const OCC_SHEEP_KEEPER = 'B154_SheepKeeper'
const OCC_GAME_CATCHER = 'C165_GameCatcher'
const UNPLAYABLE_REASON = `cards.${CARD_ID}.choicePlayUnplayable`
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

const restoreWithHelper = (session: GameSession) => loadTestCardImpls(new GameSession(
  rehydrateState(JSON.parse(JSON.stringify(session.withCtx(() => serializeSessionSnapshot(session.state, session))))),
  HELPER_CARDS,
), HELPER_IMPLS)

const acceptOption = (response: SessionResponse) => {
  const option = response.interaction.stateId === 'wait'
    ? response.interaction.request.options?.find((entry) => entry.value !== '__skip__')
    : undefined
  expect(option).toBeDefined()
  return option!.value
}

const playOption = (response: SessionResponse) =>
  response.interaction.stateId === 'wait'
    ? response.interaction.request.options?.find((option) => option.value === 'play')
    : undefined

const fenceSheepPasture = (player: PlayerState, sheep: number) => {
  player.fenceSegments = ['H-0-1', 'H-0-2', 'H-1-1', 'H-1-2', 'V-0-1', 'V-0-3']
    .map((edge) => ({ edge, type: 'fence' as const, source: { kind: 'own' as const, ownerPlayerId: player.id } }))
  player.stableTiles = [{ row: 0, col: 1 }]
  player.pastures = [{
    id: 'sheep-pasture',
    size: 2,
    tiles: [{ row: 0, col: 1 }, { row: 0, col: 2 }],
    stables: 1,
    animalType: sheep > 0 ? 'sheep' : null,
    animalCount: sheep,
  }]
  player.resources.sheep = sheep
}

const makeSession = (opts: {
  food?: number
  gameSeed?: number
  occupationHand?: string[]
  playerCount?: number
  consumedStables?: number
  configure?: (state: GameState) => void
} = {}) => {
  const {
    food = 3,
    gameSeed = 42,
    occupationHand = [OCC_A, OCC_B],
    playerCount = 2,
    consumedStables = 0,
    configure,
  } = opts
  const session = new GameSession(gameSeed, undefined, { playerCount })
  stabilizeRandomHands(session.state.players)
  const state = session.getState().state
  state.currentPlayerIndex = 0
  state.round = 1
  state.roundPhase = 'work'

  const p0 = state.players[0]!
  setActiveWorkerCount(p0, 2)
  setWorkersAtHome(state, p0, 2)
  p0.minorHand = [CARD_ID]
  p0.occupationHand = occupationHand
  p0.resources.food = food
  p0.supplyTokensConsumed = consumedStables > 0 ? { stable: consumedStables } : {}

  state.players.slice(1).forEach((player) => {
    setActiveWorkerCount(player, 2)
    setWorkersAtHome(state, player, 2)
    player.resources.food = 5
  })

  configure?.(state)
  session.loadState(state)
  return session
}

const playB3 = (session: GameSession) => {
  let resp = session.takeAction(0, 'meeting-place')
  expect(resp.ok).toBe(true)
  expect(resp.interaction.stateId).toBe('wait')
  if (resp.interaction.stateId !== 'wait') return resp
  const improvementOption = resp.interaction.request.options?.find((option) => option.value.startsWith('action-improvement-'))
  if (improvementOption) {
    resp = session.resolveChoice(0, improvementOption.value)
    expect(resp.ok).toBe(true)
  }
  if (resp.interaction.sourceCard === CARD_ID) return resp
  if (!resp.state.players[0]!.minorHand.includes(CARD_ID)) return resp
  expect(resp.interaction.stateId).toBe('wait')
  if (resp.interaction.stateId !== 'wait') return resp
  const cardOption = resp.interaction.request.options?.find((option) => option.value === CARD_ID)
  expect(cardOption).toBeDefined()
  return session.resolveChoice(0, cardOption!.value)
}

const playB3AfterFamilyGrowth = (session: GameSession) => {
  let resp = session.takeAction(0, 'wish-children')
  expect(resp.ok).toBe(true)
  if (resp.interaction.stateId !== 'wait') return resp
  const improvementOption = resp.interaction.request.options?.find((option) =>
    option.value.startsWith('action-improvement-'))
  expect(improvementOption).toBeDefined()
  resp = session.resolveChoice(0, improvementOption!.value)
  if (resp.interaction.sourceCard === CARD_ID) return resp
  if (!resp.state.players[0]!.minorHand.includes(CARD_ID)) return resp
  if (resp.interaction.stateId !== 'wait') return resp
  const cardOption = resp.interaction.request.options?.find((option) => option.value === CARD_ID)
  expect(cardOption).toBeDefined()
  return session.resolveChoice(0, cardOption!.value)
}

describe('B003_Moonshine session', () => {
  it('keeps the revealed occupation private after Moonshine passes to the next player', () => {
    const session = makeSession({ food: 3, gameSeed: 42 })
    const response = playB3(session)
    expect(session.getOutcomeRehearsalOffer(0)).toBeUndefined()
    expect(response.state.rngTick).toBe(1)
    expect(response.ok).toBe(true)
    expect(response.interaction.stateId).toBe('wait')
    if (response.interaction.stateId !== 'wait') throw new Error('expected revealed choice')
    const pick = response.interaction.promptParams?.cardId
    expect([OCC_A, OCC_B]).toContain(pick)
    const [owner, opponent] = response.state.players
    expect(opponent!.minorHand).toContain(CARD_ID)
    expect(JSON.stringify(session.buildSyncPayload(response, [owner!.id]))).toContain(String(pick))
    for (const viewer of [opponent!.id, null]) {
      expect(JSON.stringify(session.buildSyncPayload(response, viewer === null ? [] : [viewer]))).not.toContain(String(pick))
    }
    expect(owner!.resources.food).toBe(3)
    expect(owner!.occupationPlayed).toEqual([])
  })

  it('case 1: onBuy emits a choice pending with play and pass options', () => {
    const session = makeSession({ food: 3 })

    const resp = playB3(session)

    expect(resp.ok).toBe(true)
    expect(resp.interaction.stateId).toBe('wait')
    if (resp.interaction.stateId !== 'wait') return

    expect(resp.interaction.sourceCard).toBe(CARD_ID)

    const optionValues = resp.interaction.request.options?.map((o) => o.value).sort()
    expect(optionValues).toEqual(['pass', 'play'])

    const p0 = resp.state.players[0]!
    const cachedOcc = p0.cardStates?.[CARD_ID]?.privateData?.occ
    expect(cachedOcc === OCC_A || cachedOcc === OCC_B).toBe(true)
    expect(resp.interaction.promptParams).toEqual({ cardId: cachedOcc })

    const ownerInteraction = session.buildSyncPayload(resp, [p0.id]).interaction
    expect(ownerInteraction.stateId === 'wait' && ownerInteraction.promptParams).toEqual({ cardId: cachedOcc })
    const otherInteraction = session.buildSyncPayload(resp, [resp.state.players[1]!.id]).interaction
    expect(otherInteraction.stateId === 'wait' && otherInteraction.request.kind).toBe('private-prompt')
    expect(JSON.stringify(otherInteraction)).not.toContain(String(cachedOcc))

    expect(p0.minorHand).not.toContain(CARD_ID)
    expect(p0.minorPlayed).not.toContain(CARD_ID)
    expect(resp.state.players[1]!.minorHand).toContain(CARD_ID)

    expect(p0.resources.food).toBe(3)
  })

  it('empty occupation hand produces no play-or-pass choice', () => {
    const session = makeSession()
    session.state.players[0]!.occupationHand = []
    const resp = playB3(session)
    expect(resp.ok).toBe(true)
    expect(resp.interaction.stateId === 'wait' ? resp.interaction.request.kind : resp.interaction.stateId).toBe('confirm-next-player')
    expect(resp.state.players[0]!.occupationHand).toEqual([])
    expect(resp.state.players[1]!.minorHand).toContain(CARD_ID)
  })

  it('case 2: resolveChoice(play) routes through occupation and deducts 2 food', () => {
    const session = makeSession({ food: 3 })

    const b3Resp = playB3(session)
    expect(b3Resp.interaction.stateId).toBe('wait')
    if (b3Resp.interaction.stateId !== 'wait') return

    const pickedOcc = b3Resp.state.players[0]!.cardStates?.[CARD_ID]?.privateData?.occ as string | undefined
    expect(pickedOcc).toBeDefined()

    const playResp = session.resolveChoice(0, 'play')
    expect(playResp.ok).toBe(true)

    const p0After = playResp.state.players[0]!
    expect(p0After.occupationPlayed).toContain(pickedOcc)
    expect(p0After.occupationHand).not.toContain(pickedOcc)
    expect(p0After.resources.food).toBe(1)
  })

  it('case 3: resolveChoice(pass) moves the picked occupation to p2 hand', () => {
    const session = makeSession({ food: 3 })

    const b3Resp = playB3(session)
    expect(b3Resp.interaction.stateId).toBe('wait')
    if (b3Resp.interaction.stateId !== 'wait') return

    const pickedOcc = b3Resp.state.players[0]!.cardStates?.[CARD_ID]?.privateData?.occ as string | undefined
    expect(pickedOcc).toBeDefined()

    const passResp = session.resolveChoice(0, 'pass')
    expect(passResp.ok).toBe(true)

    const p0After = passResp.state.players[0]!
    const p1After = passResp.state.players[1]!

    expect(p0After.occupationHand).not.toContain(pickedOcc)
    expect(p1After.occupationHand).toContain(pickedOcc)
    expect(p0After.resources.food).toBe(3)
  })

  it('case 4: play option disabled when food < 2; resolveChoice(play) returns ok:false', () => {
    const session = makeSession({ food: 1 })

    const b3Resp = playB3(session)
    expect(b3Resp.interaction.stateId).toBe('wait')
    if (b3Resp.interaction.stateId !== 'wait') return

    const playOption = b3Resp.interaction.request.options?.find((o) => o.value === 'play')
    expect(playOption).toBeDefined()
    expect(playOption?.disabled).toBe(true)

    const badResp = session.resolveChoice(0, 'play')
    expect(badResp.ok).toBe(false)
    expect(badResp.error ?? '').toMatch(/disabled/)

    const passResp = session.resolveChoice(0, 'pass')
    expect(passResp.ok).toBe(true)

    const p0After = passResp.state.players[0]!
    const p1After = passResp.state.players[1]!
    expect(p0After.occupationHand.length).toBe(1)
    expect(p1After.occupationHand.length).toBeGreaterThan(0)
  })

  it('disables play when the revealed B149 cannot remove three stables, while pass still works', () => {
    const session = makeSession({ food: 2, occupationHand: [OCC_EXTRA_COST], playerCount: 4, consumedStables: 3 })
    const offered = playB3(session)
    expect(offered.state.players[0]!.cardStates?.[CARD_ID]?.privateData?.occ).toBe(OCC_EXTRA_COST)
    expect(playOption(offered)).toMatchObject({ disabled: true, disabledReasonKey: UNPLAYABLE_REASON })

    expect(assertRejectedUnchanged(session, () => session.resolveChoice(0, 'play')).error ?? '').toMatch(/disabled/)
    const passed = session.resolveChoice(0, 'pass')
    expect(passed.ok, passed.error).toBe(true)
    expect(passed.state.players[0]!.resources.food).toBe(2)
    expect(passed.state.players[0]!.occupationPlayed).not.toContain(OCC_EXTRA_COST)
    expect(passed.state.players[1]!.occupationHand).toContain(OCC_EXTRA_COST)
  })

  it('disables play when the revealed B149 has no wood for its fences, and keeps it after a restore', () => {
    let session = makeSession({
      food: 2,
      occupationHand: [OCC_EXTRA_COST],
      playerCount: 4,
      configure: (state) => { state.players[0]!.resources.wood = 1 },
    })
    expect(playOption(playB3(session))).toMatchObject({ disabled: true, disabledReasonKey: UNPLAYABLE_REASON })
    session = new GameSession(rehydrateState(JSON.parse(JSON.stringify(serializeSessionSnapshot(session.state, session)))))
    expect(playOption(session.getState())).toMatchObject({ disabled: true, disabledReasonKey: UNPLAYABLE_REASON })
    assertRejectedUnchanged(session, () => session.resolveChoice(0, 'play'))
    session.dispose()
  })

  it('plays a revealed B149 whose stables and fence wood are available', () => {
    const session = makeSession({
      food: 2,
      occupationHand: [OCC_EXTRA_COST],
      playerCount: 4,
      configure: (state) => { state.players[0]!.resources.wood = 2 },
    })
    const offered = playB3(session)
    expect(playOption(offered)?.disabled).not.toBe(true)
    const played = session.resolveChoice(0, 'play')
    expect(played.ok, played.error).toBe(true)
    expect(played.state.players[0]!.occupationPlayed).toContain(OCC_EXTRA_COST)
    expect(played.state.players[0]!.supplyTokensConsumed?.stable).toBe(3)
    expect(played.interaction.stateId === 'wait' && played.interaction.request.kind).toBe('farm-select')
  })

  it('disables play for a revealed C165 whose choice policy cannot reserve its harvest food', () => {
    const session = makeSession({ food: 2, occupationHand: [OCC_GAME_CATCHER] })
    const offered = playB3(session)
    expect(playOption(offered)).toMatchObject({ disabled: true, disabledReasonKey: UNPLAYABLE_REASON })
    assertRejectedUnchanged(session, () => session.resolveChoice(0, 'play'))
    expect(session.resolveChoice(0, 'pass').ok).toBe(true)
  })

  it('plays a revealed C165 when its harvest food stays reserved after the 2-food cost', () => {
    const session = makeSession({ food: 8, occupationHand: [OCC_GAME_CATCHER] })
    expect(playOption(playB3(session))?.disabled).not.toBe(true)
    const played = session.resolveChoice(0, 'play')
    expect(played.ok, played.error).toBe(true)
    expect(played.state.players[0]!.occupationPlayed).toContain(OCC_GAME_CATCHER)
  })

  it('disables play for a revealed B154 while 7 sheep break its prerequisite', () => {
    const session = makeSession({
      food: 2,
      occupationHand: [OCC_SHEEP_KEEPER],
      playerCount: 4,
      configure: (state) => fenceSheepPasture(state.players[0]!, 7),
    })
    const offered = playB3(session)
    expect(playOption(offered)).toMatchObject({ disabled: true, disabledReasonKey: UNPLAYABLE_REASON })
    assertRejectedUnchanged(session, () => session.resolveChoice(0, 'play'))
    const passed = session.resolveChoice(0, 'pass')
    expect(passed.ok, passed.error).toBe(true)
    expect(passed.state.players[1]!.occupationHand).toContain(OCC_SHEEP_KEEPER)
  })

  it('plays a revealed B154 with 6 sheep', () => {
    const session = makeSession({
      food: 2,
      occupationHand: [OCC_SHEEP_KEEPER],
      playerCount: 4,
      configure: (state) => fenceSheepPasture(state.players[0]!, 6),
    })
    expect(playOption(playB3(session))?.disabled).not.toBe(true)
    const played = session.resolveChoice(0, 'play')
    expect(played.ok, played.error).toBe(true)
    expect(played.state.players[0]!.occupationPlayed).toContain(OCC_SHEEP_KEEPER)
    expect(played.state.players[0]!.resources.food).toBe(0)
  })

  it('re-projects play when cooking a sheep makes the revealed B154 playable again', () => {
    const session = makeSession({
      food: 2,
      occupationHand: [OCC_SHEEP_KEEPER],
      playerCount: 4,
      configure: (state) => {
        state.players[0]!.improvements = ['Major_Fireplace1']
        fenceSheepPasture(state.players[0]!, 7)
      },
    })
    expect(playOption(playB3(session))).toMatchObject({ disabled: true, disabledReasonKey: UNPLAYABLE_REASON })
    let response = session.takeAnytimeAction(0, 'exchange')
    expect(response.ok, response.error).toBe(true)
    const cooking = response.interaction.request.options.find((option) =>
      option.effectPreview?.kind === 'resourceExchange' && option.effectPreview.resourcesPaid?.sheep !== undefined)!
    response = session.resolveChoice(0, `bulk:${cooking.value.split(':')[1]}=1`)
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources.sheep).toBe(6)
    expect(playOption(response)?.disabled).not.toBe(true)
    expect(playOption(response)?.disabledReasonKey).toBeUndefined()
    response = session.resolveChoice(0, 'play')
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.occupationPlayed).toContain(OCC_SHEEP_KEEPER)
  })

  it('enables the same revealed occupation after cooking in a restored purchase window', () => {
    let session = makeSession({ food: 1, occupationHand: [OCC_A] })
    const player = session.state.players[0]!
    player.improvements = ['Major_Fireplace1']
    player.resources.sheep = 1
    player.houseAnimals = Object.fromEntries(player.roomTiles.slice(0, 1).map(tile => [`${tile.row}-${tile.col}`, 'sheep']));
    const offered = playB3(session)
    expect(offered.interaction.request.options.find((option) => option.value === 'play')?.disabled).toBe(true)
    const snapshot = serializeSessionSnapshot(session.state, session)
    session = new GameSession(rehydrateState(JSON.parse(JSON.stringify(snapshot))))
    let response = session.takeAnytimeAction(0, 'exchange')
    expect(response.ok, response.error).toBe(true)
    const cooking = response.interaction.request.options.find((option) =>
      option.effectPreview?.kind === 'resourceExchange' && option.effectPreview.resourcesPaid?.sheep === 1)!
    response = session.resolveChoice(0, cooking.value)
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources.food).toBe(3)
    expect(response.interaction.request.options.find((option) => option.value === 'play')?.disabled).not.toBe(true)
    expect(response.state.players[0]!.cardStates[CARD_ID]?.privateData?.occ).toBe(OCC_A)
    const beforeReads = JSON.stringify({ events: response.state.events, log: response.state.log, scores: response.scores })
    session.getState()
    const read = session.getState()
    expect(JSON.stringify({ events: read.state.events, log: read.state.log, scores: read.scores })).toBe(beforeReads)
    response = session.undoStep(0)
    expect(response.ok, response.error).toBe(true)
    response = session.resolveChoice(0, 'cancel')
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources).toMatchObject({ food: 1, sheep: 1 })
    expect(response.interaction.request.options.find((option) => option.value === 'play')?.disabled).toBe(true)
    expect(response.state.players[0]!.cardStates[CARD_ID]?.privateData?.occ).toBe(OCC_A)
    response = session.takeAnytimeAction(0, 'exchange')
    expect(response.ok, response.error).toBe(true)
    response = session.resolveChoice(0, cooking.value)
    expect(response.ok, response.error).toBe(true)
    response = session.resolveChoice(0, 'play')
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources.food).toBe(1)
    expect(response.state.players[0]!.occupationPlayed.filter((id) => id === OCC_A)).toHaveLength(1)
  })

  it('leaves a designed block after the revealed occupation only through undoStep, back to the same B3 choice', () => {
    const live = createWorkSession({
      seed: 42,
      customCards: HELPER_CARDS,
      cardImpls: HELPER_IMPLS,
      configure: (state) => {
        state.round = 1
        state.currentPlayerIndex = 0
        const player = state.players[0]!
        setActiveWorkerCount(player, 2)
        setWorkersAtHome(state, player, 2)
        player.minorHand = [CARD_ID]
        player.occupationHand = [HELPER_OCCUPATION]
        player.minorPlayed = ['D014_HammerCrusher']
        player.houseType = 'clay'
        player.rooms = 2
        player.roomTiles = [{ row: 1, col: 0 }, { row: 2, col: 0 }]
        Object.assign(player.resources, { food: 2, clay: 3, reed: 1, stone: 3 })
      },
    })
    const b3Resp = playB3(live)
    expect(b3Resp.interaction.stateId).toBe('wait')
    if (b3Resp.interaction.stateId !== 'wait') return
    expect(playOption(b3Resp)?.disabled).not.toBe(true)
    expect(b3Resp.state.pendingUndoBoundary).toBe(true)
    const revealed = b3Resp.state.players[0]!.cardStates?.[CARD_ID]?.privateData?.occ
    expect(revealed).toBe(HELPER_OCCUPATION)
    const cardsAt = (response: SessionResponse) => ({
      hands: response.state.players.map(({ minorHand, occupationHand }) => ({ minorHand, occupationHand })),
      decks: response.state.ordinaryCardDecks,
      revealed: response.state.players[0]!.cardStates?.[CARD_ID]?.privateData?.occ,
    })
    const atChoice = structuredClone(cardsAt(b3Resp))
    const beforeEvents = structuredClone(b3Resp.state.events)
    const beforeScores = structuredClone(b3Resp.scores)

    const blockAfterPlay = (session: GameSession) => {
      const played = session.resolveChoice(0, 'play')
      expect(played.ok, played.error).toBe(true)
      expect(played.interaction).toMatchObject({ stateId: 'wait', sourceCard: HELPER_OCCUPATION, request: { kind: 'choice' } })
      const renovating = session.resolveChoice(0, acceptOption(played))
      expect(renovating.ok, renovating.error).toBe(true)
      expect(renovating.state.players[0]!.resources).toMatchObject({ clay: 5, reed: 2, stone: 3 })
      const building = session.resolveChoice(0, acceptOption(renovating))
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
      expect(blocked.state.players[0]!.occupationPlayed).toContain(HELPER_OCCUPATION)
      expect(blocked.state.players[0]).toMatchObject({
        houseType: 'clay',
        rooms: 3,
        resources: { food: 0, clay: 0, reed: 0, stone: 3 },
      })
      expect(session.createSessionPrivateCursor().provisionalContinuationScopes).toEqual([])
      expect(assertRejectedUnchanged(session, () => session.undoAction()).error).toBe('no action snapshot')
    }

    const undoToChoice = (session: GameSession) => {
      let response = session.getState()
      for (let step = 0; step < 4 && response.interaction.sourceCard !== CARD_ID; step += 1) {
        response = session.undoStep()
        expect(response.ok, response.error).toBe(true)
      }
      return response
    }

    expectBlocked(live, blockAfterPlay(live))
    const session = restoreWithHelper(live)
    live.dispose()
    expectBlocked(session, session.getState())

    const back = undoToChoice(session)
    expect(back.interaction.stateId).toBe('wait')
    if (back.interaction.stateId !== 'wait') return
    expect(back.interaction.sourceCard).toBe(CARD_ID)
    expect(back.interaction.promptKey).toBe('cards.B003_Moonshine.choice')
    expect(back.interaction.promptParams).toEqual({ cardId: revealed })
    expect(back.interaction.request.options?.map((option) => option.value).sort()).toEqual(['pass', 'play'])
    expect(playOption(back)?.disabled).not.toBe(true)
    expect(back.interaction.rejectedCommandKeys).toBeUndefined()
    expect(back.state.pendingUndoBoundary).toBe(true)
    expect(cardsAt(back)).toEqual(atChoice)
    const restored = back.state.players[0]!
    expect(restored).toMatchObject({ houseType: 'clay', rooms: 2, resources: { food: 2, clay: 3, reed: 1, stone: 3 } })
    expect(workersAvailable(back.state, restored)).toBe(1)
    expect(back.state.events).toEqual(beforeEvents)
    expect(back.scores).toEqual(beforeScores)
    expect(assertRejectedUnchanged(session, () => session.undoStep()).error).toBe('cannot undo past boundary')
    expect(assertRejectedUnchanged(session, () => session.undoAction()).error).toBe('cannot undo past boundary')

    expectBlocked(session, blockAfterPlay(session))
    expect(undoToChoice(session).state.pendingUndoBoundary).toBe(true)
    expect(cardsAt(session.getState())).toEqual(atChoice)

    const passResp = session.resolveChoice(0, 'pass')
    expect(passResp.ok, passResp.error).toBe(true)
    expect(passResp.state.players[0]!.occupationHand).not.toContain(HELPER_OCCUPATION)
    expect(passResp.state.players[1]!.occupationHand).toContain(HELPER_OCCUPATION)
    session.dispose()
  })

  it('case 5: solo game — pass discards the picked occupation', () => {
    const session = makeSession({ food: 3, occupationHand: [OCC_A], playerCount: 1 })
    const state = session.getState().state
    state.round = 14
    state.currentPlayerIndex = 0
    const p0 = state.players[0]!
    setActiveWorkerCount(p0, 2)
    setWorkersAtHome(state, p0, 2)
    p0.rooms = 3
    p0.minorHand = [CARD_ID]
    p0.occupationHand = [OCC_A]
    p0.resources.food = 3
    session.loadState(state)

    const b3Resp = playB3AfterFamilyGrowth(session)
    expect(b3Resp.interaction.stateId).toBe('wait')
    if (b3Resp.interaction.stateId !== 'wait') return

    const pickedOcc = b3Resp.state.players[0]!.cardStates?.[CARD_ID]?.privateData?.occ as string | undefined
    expect(pickedOcc).toBeDefined()

    const passResp = session.resolveChoice(0, 'pass')
    expect(passResp.ok).toBe(true)

    const p0After = passResp.state.players[0]!
    expect(p0After.occupationHand).not.toContain(pickedOcc)
    expect(passResp.state.players.length).toBe(1)
  })

  it('case 6: same gameSeed and same hand always pick the same occupation', () => {
    const session1 = makeSession({ gameSeed: 42 })
    const session2 = makeSession({ gameSeed: 42 })

    const resp1 = playB3(session1)
    const resp2 = playB3(session2)

    expect(resp1.interaction.stateId).toBe('wait')
    expect(resp2.interaction.stateId).toBe('wait')
    if (resp1.interaction.stateId !== 'wait' || resp2.interaction.stateId !== 'wait') return

    const pick1 = resp1.state.players[0]!.cardStates?.[CARD_ID]?.privateData?.occ
    const pick2 = resp2.state.players[0]!.cardStates?.[CARD_ID]?.privateData?.occ

    expect(pick1).toBeDefined()
    expect(pick2).toBeDefined()
    expect(pick1).toBe(pick2)
  })

  it('case 7: undoStep is blocked after B3 random-pick (undo boundary)', () => {
    const session = makeSession({ food: 3 })

    const b3Resp = playB3(session)
    expect(b3Resp.interaction.stateId).toBe('wait')
    if (b3Resp.interaction.stateId !== 'wait') return

    const pickBefore = b3Resp.state.players[0]!.cardStates?.[CARD_ID]?.privateData?.occ
    expect(pickBefore).toBeDefined()

    const undoResp = session.undoStep()
    expect(undoResp.ok).toBe(false)
    expect(undoResp.error).toBe('cannot undo past boundary')
    expect(session.undoAction()).toMatchObject({ ok: false, error: 'cannot undo past boundary' })

    const stateAfterUndo = session.getState().state
    const pickAfter = stateAfterUndo.players[0]?.cardStates?.[CARD_ID]?.privateData?.occ
    expect(pickAfter).toBeDefined()
  })

  it('case 8: resolveChoice(play) fires the played occupation onBuy — A117 grants wood', () => {
    const session = makeSession({ food: 3, gameSeed: 42 })
    const state = session.getState().state

    const p0 = state.players[0]!
    p0.occupationHand = [OCC_B]
    p0.minorHand = [CARD_ID]
    p0.resources.food = 3
    p0.resources.wood = 0
    p0.minorPlayed = ['A010_WoodenShed']

    session.loadState(state)

    const b3Resp = playB3(session)
    expect(b3Resp.interaction).toMatchObject({ stateId: 'wait', sourceCard: CARD_ID })
    expect(b3Resp.state.players[0]!.cardStates?.[CARD_ID]?.privateData?.occ).toBe(OCC_B)
    expect(b3Resp.state.players[0]!.minorPlayed).toEqual(['A010_WoodenShed'])
    expect(b3Resp.state.players[1]!.minorHand).toContain(CARD_ID)
    expect(b3Resp.state.players[0]!.resources.wood).toBe(0)

    const playResp = session.resolveChoice(0, 'play')
    expect(playResp.ok, playResp.error).toBe(true)

    const p0After = playResp.state.players[0]!
    expect(p0After.resources).toMatchObject({ wood: 1, food: 1 })
    expect(p0After.occupationPlayed).toEqual([OCC_B])
    expect(p0After.minorPlayed).toEqual(['A010_WoodenShed'])
  })
})

describe('ae-negative-18-random', () => {
  const { CARD, A, B, sessions, save, ok, setup, buy, pick } = audit18Random
  afterEach(()=>sessions.splice(0).forEach(s=>s.dispose()))
  it('B003 N1 real purchase reveals exactly one member and only that occupation plays for two food',()=>{const s=setup(),pending=buy(s),selected=pick(pending);assert.ok([A,B].includes(selected));assertRejectedUnchanged(s,()=>s.resolveChoice(0,'play-another'));assertRejectedUnchanged(s,()=>s.resolveChoice(1,'play'));const r=ok(s.resolveChoice(0,'play'));assert.ok(r.state.players[0]!.occupationPlayed.includes(selected));assert.equal(r.state.players[0]!.occupationPlayed.length,1);assert.equal(r.state.players[0]!.resources.food,0);assert.ok(!r.state.players[0]!.occupationHand.includes(selected));assert.ok(r.state.players[1]!.minorHand.includes(CARD));assert.ok(!r.state.players[1]!.occupationHand.includes(selected));save('B003-N1',{pending,r,selected})})
  it('B003 N2 zero or one food disables play but passes chosen occupation only to left without payment',()=>{for(const food of[0,1]){const s=setup(food),pending=buy(s),selected=pick(pending);assert.ok(pending.interaction.stateId==='wait'&&pending.interaction.request.kind==='choice');assert.equal(pending.interaction.request.options.find(o=>o.value==='play')!.disabled,true);assertRejectedUnchanged(s,()=>s.resolveChoice(0,'play'));const r=ok(s.resolveChoice(0,'pass'));assert.equal(r.state.players[0]!.resources.food,food);assert.ok(!r.state.players[0]!.occupationHand.includes(selected));assert.ok(r.state.players[1]!.occupationHand.includes(selected));for(const actor of[2,3])assert.ok(!r.state.players[actor]!.occupationHand.includes(selected));save(`B003-N2-${food}`,{pending,r,selected})}})
  it('B003 N3 declined play with sufficient food passes without applying occupation effect',()=>{const s=setup(2,[B],state=>state.players[0]!.minorPlayed=['A030_BakingSheet']),pending=buy(s),r=ok(s.resolveChoice(0,'pass'));assert.equal(r.state.players[0]!.resources.food,2);assert.equal(r.state.players[0]!.resources.wood,0);assert.ok(r.state.players[1]!.occupationHand.includes(B));assert.ok(!r.state.players[0]!.occupationPlayed.includes(B));save('B003-N3',{pending,r})})
  it('B003 N4 chosen Wood Carrier onBuy applies once after two food occupation payment',()=>{const s=setup(2,[B],state=>state.players[0]!.minorPlayed=['A030_BakingSheet']),pending=buy(s),r=ok(s.resolveChoice(0,'play'));assert.equal(r.state.players[0]!.resources.food,0);assert.equal(r.state.players[0]!.resources.wood,1);assert.ok(r.state.players[0]!.occupationPlayed.includes(B));assertRejectedUnchanged(s,()=>s.resolveChoice(0,'play'));save('B003-N4',{pending,r})})
  it('B003 N5 reveal boundary prevents undo reroll and rejected commands preserve exact cached occupation',()=>{const s=setup(),pending=buy(s),selected=pick(pending);assertRejectedUnchanged(s,()=>s.undoStep());assertRejectedUnchanged(s,()=>s.undoAction());assert.equal(pick(s.getState()),selected);assertRejectedUnchanged(s,()=>s.resolveChoice(0,'reroll'));assert.equal(pick(s.getState()),selected);const r=ok(s.resolveChoice(0,'pass'));save('B003-N5',{pending,r,selected})})
})
