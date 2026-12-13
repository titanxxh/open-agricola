import { afterEach, describe, expect, it } from 'vitest'
import { GameSession, type SessionResponse } from '../game/authoritative-session'
import type { ActionFlow, GameState, PlayerState } from '../../shared/contract/types'
import { setActiveWorkerCount, setWorkersAtHome } from '../../shared/domain/player'
import { rehydrateState, serializeSessionSnapshot } from '../../shared/session/serialization'
import {
  createMoorHarvestSession,
  createReturnHomeStageSession,
  createWorkSession,
  forkSession,
  registerReturnHomeStageCards,
  startHarvestRoundEnd,
  type StageFlow,
} from './_helpers/session-fixtures'
import { assertUndoInvariants, observeUndo, undoAvailability, undoHistorySeats, waitingSeatOf } from './_helpers/session-assertions'
import '../../shared/cards/A/A092_AdoptiveParents'
import '../../shared/cards/A/A116_WoodCutter'
import '../../shared/cards/A/A117_WoodCarrier'
import '../../shared/cards/B/B003_Moonshine'

const NO_STEP = 'no history to undo'
const NO_ACTION = 'no action snapshot'
const SEALED = 'cannot undo past boundary'

const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))
const track = <T extends GameSession>(session: T): T => {
  sessions.push(session)
  return session
}

type Wait = Extract<SessionResponse['interaction'], { stateId: 'wait' }>
type Run = (command: () => SessionResponse) => SessionResponse

const waitOf = (response: SessionResponse): Wait => {
  expect(response.ok, response.error).toBe(true)
  if (response.interaction.stateId !== 'wait') throw new Error(`expected a prompt, got ${response.interaction.stateId}`)
  return response.interaction
}

const expectWait = (response: SessionResponse, playerIndex: number, kind: Wait['request']['kind']): Wait => {
  const wait = waitOf(response)
  expect({ playerIndex: wait.playerIndex, kind: wait.request.kind }).toEqual({ playerIndex, kind })
  return wait
}

const undoCommands = (response: SessionResponse) => undoAvailability(response).undoCommands

const expectRefused = (session: GameSession, command: 'undoStep' | 'undoAction', error: string) => {
  const response = session[command]()
  expect(response.ok).toBe(false)
  expect(response.error).toBe(error)
}

const choose = (session: GameSession, response: SessionResponse, labelKey: string): SessionResponse => {
  const wait = waitOf(response)
  const options = wait.request.kind === 'choice' ? wait.request.options : []
  const option = options.find(candidate => candidate.labelKey === labelKey)
  if (!option) throw new Error(`missing ${labelKey} in ${JSON.stringify(options.map(candidate => candidate.labelKey))}`)
  return session.resolveChoice(wait.playerIndex, option.value)
}

const answer = (session: GameSession, response: SessionResponse): SessionResponse => {
  const wait = waitOf(response)
  const request = wait.request
  switch (request.kind) {
    case 'feed': return session.resolveChoice(wait.playerIndex, 'confirm', { selections: [] })
    case 'heating': return session.resolveChoice(wait.playerIndex, 'confirm', { fuelUsed: 2, selections: [] })
    case 'confirm-player-switch': return session.resolveChoice(request.fromPlayerIndex, 'confirm')
    case 'confirm-next-player': return session.resolveChoice(wait.playerIndex, 'confirm')
    case 'animal-reorg': return session.resolveChoice(wait.playerIndex, 'confirm', { zones: request.zones })
    case 'choice': {
      const option = request.options.find(candidate => candidate.value === '__skip__')
        ?? request.options.find(candidate => candidate.disabled !== true)
      if (!option) throw new Error('no enabled option')
      return session.resolveChoice(wait.playerIndex, option.value)
    }
    default: throw new Error(`no scripted answer for ${request.kind}`)
  }
}

const throughSwitches = (session: GameSession, response: SessionResponse, run: Run = command => command()): SessionResponse => {
  let current = response
  for (let step = 0; step < 8 && current.interaction.stateId === 'wait' && current.interaction.request.kind === 'confirm-player-switch'; step++) {
    const pending = current
    current = run(() => answer(session, pending))
  }
  return current
}

const drive = (session: GameSession, run: Run, first: SessionResponse, stop: (response: SessionResponse) => boolean) => {
  let response = first
  const trace: string[] = []
  let answered = 0
  let nextUndoAt = 0
  for (let step = 0; step < 60 && !stop(response); step++) {
    const wait = waitOf(response)
    if (response.interaction.allowedCommands.includes('undoStep') && answered >= nextUndoAt) {
      trace.push(`${wait.playerIndex}:${wait.request.kind}:undo`)
      response = run(() => session.undoStep())
      expect(waitingSeatOf(session)).toBe(wait.playerIndex)
      nextUndoAt = answered + 2
      continue
    }
    trace.push(`${wait.playerIndex}:${wait.request.kind}`)
    response = run(() => answer(session, response))
    answered += 1
  }
  expect(stop(response), JSON.stringify(response.interaction)).toBe(true)
  return { response, trace }
}

const foodOrWood = (id: string, targetPlayerId?: string): ActionFlow => ({
  type: 'xor',
  ...(targetPlayerId ? { targetPlayerId } : {}),
  children: [
    { type: 'leaf', actionId: 'gain', params: { food: 1 }, sourceCard: id, choiceLabelKey: 'test.food', ...(targetPlayerId ? { targetPlayerId } : {}) },
    { type: 'leaf', actionId: 'gain', params: { wood: 1 }, sourceCard: id, choiceLabelKey: 'test.wood', ...(targetPlayerId ? { targetPlayerId } : {}) },
  ],
})

const choice: StageFlow = id => foodOrWood(id)
const sheep: StageFlow = id => ({ type: 'leaf', actionId: 'gain', params: { sheep: 3 }, sourceCard: id })
const alternating: StageFlow = (id, playerIds) => ({
  type: 'seq',
  children: [foodOrWood(id), foodOrWood(id), foodOrWood(id, playerIds[1]), foodOrWood(id)],
})

const stageSession = (flows: Array<StageFlow | null>) => {
  const session = track(createReturnHomeStageSession(flows))
  const prepare = (fork: GameSession) => { registerReturnHomeStageCards(fork, flows) }
  return { session, prepare, run: observeUndo(session, prepare) }
}

const restoreMidway = (session: GameSession, prepare?: (fork: GameSession) => void): GameSession =>
  track(forkSession(session, prepare))

const B138 = 'B138_ForestGuardian'
const FIREPLACE = 'Major_Fireplace1'

const fireplaceTrade = (response: SessionResponse): string => {
  const request = waitOf(response).request
  const option = request.kind === 'choice' ? request.options.find(candidate => candidate.sourceCard === FIREPLACE) : undefined
  if (!option) throw new Error('missing Fireplace trade')
  return option.value
}

const giveFireplace = (session: GameSession, vegetable: number): void => {
  const player = session.state.players[0]!
  player.improvements = [FIREPLACE]
  session.state.availableMajorImprovements = session.state.availableMajorImprovements.filter(id => id !== FIREPLACE)
  player.resources.vegetable = vegetable
  session.loadState(session.state)
}

const b138Session = () => track(createWorkSession({ seed: 2201, options: { playerCount: 3 }, configure: state => {
  state.round = 5
  state.currentPlayerIndex = 1
  state.players.forEach(player => {
    player.occupationPlayed = []
    player.minorPlayed = []
    Object.assign(player.resources, { wood: 0, food: 0, vegetable: 0, grain: 0 })
  })
  state.players[0]!.occupationPlayed = [B138]
  const payer = state.players[1]!
  payer.improvements = [FIREPLACE]
  state.availableMajorImprovements = state.availableMajorImprovements.filter(id => id !== FIREPLACE)
  payer.resources.vegetable = 1
  state.actionSpaces.find(space => space.id === 'forest')!.resources.wood = 5
} }))

const storePaymentOwner = (snapshot: unknown, ownerId: string): void => {
  const nodes: Array<{ id: string; data: { ownerPlayerId?: string; childrenIds?: string[]; params?: { payerId?: string } } }> = []
  const visit = (value: unknown) => {
    if (!value || typeof value !== 'object') return
    if (Array.isArray(value)) return value.forEach(visit)
    const record = value as Record<string, unknown>
    if (typeof record.id === 'string' && record.data && typeof record.data === 'object') nodes.push(record as never)
    Object.values(record).forEach(visit)
  }
  visit(snapshot)
  const payments = nodes.filter(node => node.data.params?.payerId)
  expect(payments.length).toBeGreaterThan(0)
  const paymentIds = new Set(payments.map(node => node.id))
  for (const node of [...payments, ...nodes.filter(node => node.data.childrenIds?.some(id => paymentIds.has(id)))]) {
    node.data.ownerPlayerId = ownerId
  }
}

const D159 = 'D159_ReedSeller'
const SALE = 'D159-reed-seller-anytime'

const reedSellerSession = () => track(createWorkSession({ seed: 893159, options: { playerCount: 4 }, configure: state => {
  state.currentPlayerIndex = 0
  state.players.forEach(player => {
    player.minorHand = ['__test_placeholder__']
    player.occupationHand = ['__test_placeholder__']
    player.resources.food = 3
  })
  state.players[0]!.occupationPlayed = [D159]
  state.players[0]!.resources.reed = 2
} }))

const MOONSHINE = 'B003_Moonshine'

const moonshineSession = () => {
  const session = track(createWorkSession({ seed: 42, configure: state => {
    state.currentPlayerIndex = 0
    state.round = 1
    const owner = state.players[0]!
    setActiveWorkerCount(owner, 2)
    setWorkersAtHome(state, owner, 2)
    owner.minorHand = [MOONSHINE]
    owner.occupationHand = ['A116_WoodCutter', 'A117_WoodCarrier']
    owner.resources.food = 3
    state.players.slice(1).forEach(player => {
      setActiveWorkerCount(player, 2)
      setWorkersAtHome(state, player, 2)
      player.resources.food = 5
    })
  } }))
  let response = session.takeAction(0, 'meeting-place')
  const improvement = waitOf(response).request.kind === 'choice'
    ? (response.interaction as Wait & { request: { options: Array<{ value: string }> } }).request.options
      .find(option => option.value.startsWith('action-improvement-'))
    : undefined
  if (improvement) response = session.resolveChoice(0, improvement.value)
  if (response.interaction.stateId === 'wait' && response.interaction.sourceCard !== MOONSHINE) {
    response = session.resolveChoice(0, MOONSHINE)
  }
  const reveal = waitOf(response)
  expect(reveal.sourceCard).toBe(MOONSHINE)
  return { session, reveal: response }
}

describe('undo seat model', () => {
  describe('invariants at every pause', () => {
    it('holds through a harvest with feeding, heating and post-reap answers of two seats', () => {
      const session = track(createMoorHarvestSession({ grain: [1, 1], wood: [1, 1] }))
      const run = observeUndo(session)
      const { response, trace } = drive(session, run, run(() => startHarvestRoundEnd(session)),
        current => current.interaction.stateId === 'idle' || current.state.round > 4)
      expect(trace.some(entry => entry.startsWith('1:'))).toBe(true)
      expect(trace.some(entry => entry.startsWith('0:'))).toBe(true)
      expect(trace.filter(entry => entry.endsWith(':undo')).length).toBeGreaterThan(0)
      expect(response.state.round).toBe(5)
    })

    it('holds through a D159_ReedSeller sale answered by three buyers', () => {
      const session = reedSellerSession()
      const run = observeUndo(session)
      let response = run(() => session.takeAnytimeAction(0, SALE))
      expectWait(response, 0, 'confirm-player-switch')
      expect(undoCommands(response)).toContain('undoStep')
      response = run(() => answer(session, response))
      for (const buyer of [1, 2, 3]) {
        while (response.interaction.stateId === 'wait' && response.interaction.request.kind === 'confirm-player-switch') {
          response = run(() => answer(session, response))
        }
        expectWait(response, buyer, 'choice')
        expect(undoCommands(response)).toEqual([])
        response = run(() => session.resolveChoice(buyer, buyer === 2 ? 'buy' : 'decline'))
      }
      while (response.interaction.stateId === 'wait' && response.interaction.request.kind === 'confirm-player-switch') {
        response = run(() => answer(session, response))
      }
      expect(waitingSeatOf(session)).toBe(0)
      expect(response.state.players[0]!.resources).toMatchObject({ reed: 1, food: 5 })
    })

    it('holds through a B138_ForestGuardian payment window, block and undo', () => {
      const session = b138Session()
      const run = observeUndo(session)
      let response = run(() => session.takeAction(1, 'forest'))
      expectWait(response, 1, 'choice')
      expect(response.interaction.stateId === 'wait' && response.interaction.promptKey).toBe('ui.interactionBeforeAnytime')
      response = run(() => session.resolveChoice(1, 'continue'))
      expectWait(response, 1, 'engine-blocked')
      expect(undoCommands(response)).toEqual(['undoStep', 'undoAction'])
      response = run(() => session.undoAction())
      expect(response.interaction.stateId).toBe('idle')
      expect(response.state.currentPlayerIndex).toBe(1)
    })

    it('holds through an animal reorganization answered for another seat', () => {
      const { session, run } = stageSession([choice, sheep, choice])
      const { trace } = drive(session, run, run(() => session.performRoundEnd()),
        current => current.interaction.stateId !== 'wait' || current.state.roundPhase !== 'returning-home')
      expect(trace).toContain('1:animal-reorg')
    })

    it('holds through an extra-turn offer', () => {
      const session = adoptiveParentsSession()
      const run = observeUndo(session)
      let response = run(() => session.takeAction(1, 'forest'))
      response = run(() => answer(session, response))
      const turn = session.createSessionPrivateCursor().history.at(-1)!
      expect(turn.turnOffer).toBe(true)
      expect(turn.state.currentPlayerIndex).toBe(0)
      expect(turn.engineStackCursor.frames).toHaveLength(0)
      const offer = expectWait(response, 0, 'choice')
      expect(undoCommands(response)).toEqual(['undoStep', 'undoAction'])
      response = run(() => session.resolveChoice(0, (offer.request as { options: Array<{ value: string }> }).options[0]!.value))
      expect(undoCommands(response)).toContain('undoStep')
      response = run(() => session.undoStep())
      expectWait(response, 0, 'choice')
    })

    it('holds through a solo game turn', () => {
      const session = track(createWorkSession({ seed: 77, options: { playerCount: 1 } }))
      const run = observeUndo(session)
      let response = run(() => session.takeAction(0, 'forest'))
      expectWait(response, 0, 'confirm-next-player')
      expect(undoCommands(response)).toEqual(['undoStep', 'undoAction'])
      response = run(() => session.undoAction())
      expect(response.interaction.stateId).toBe('idle')
      response = run(() => session.takeAction(0, 'forest'))
      response = run(() => answer(session, response))
      expect(response.interaction.stateId).toBe('idle')
      expect(undoCommands(response)).toEqual([])
      response = run(() => session.takeAction(0, 'clay-pit'))
      expect(undoCommands(response)).toEqual(['undoStep', 'undoAction'])
    })
  })

  describe('seat changes seal history without hand-written seals', () => {
    it('keeps one seat consecutive answers undoable and seals them at the first seat change', () => {
      const { session, prepare, run } = stageSession([alternating, null])
      let response = run(() => session.performRoundEnd())
      const first = expectWait(response, 0, 'choice')
      expect(undoCommands(response)).toEqual([])
      response = run(() => choose(session, response, 'test.food'))
      expectWait(response, 0, 'choice')
      expect(undoCommands(response)).toEqual(['undoStep'])
      response = run(() => session.undoStep())
      expect(expectWait(response, 0, 'choice').request).toEqual(first.request)
      response = run(() => choose(session, response, 'test.food'))
      response = run(() => choose(session, response, 'test.wood'))
      expectWait(response, 0, 'confirm-player-switch')
      expect(undoCommands(response)).toEqual(['undoStep'])
      response = throughSwitches(session, response, run)
      expectWait(response, 1, 'choice')
      expect(undoCommands(response)).toEqual([])
      expectRefused(session, 'undoStep', NO_STEP)

      const restored = restoreMidway(session, prepare)
      response = restored.getState()
      expectWait(response, 1, 'choice')
      response = choose(restored, response, 'test.food')
      expect(waitingSeatOf(restored)).toBe(1)
      expect(undoCommands(response)).toEqual(['undoStep'])
      response = throughSwitches(restored, response)
      expectWait(response, 0, 'choice')
      expect(undoCommands(response)).toEqual([])
      expect(response.state.players.map(player => player.resources.food)).toEqual([
        session.state.players[0]!.resources.food,
        session.state.players[1]!.resources.food + 1,
      ])
      expectRefused(restored, 'undoStep', NO_STEP)
      expectRefused(restored, 'undoAction', NO_ACTION)

      response = run(() => choose(session, session.getState(), 'test.food'))
      response = throughSwitches(session, response, run)
      expectWait(response, 0, 'choice')
      expect(undoCommands(response)).toEqual([])
      expectRefused(session, 'undoStep', NO_STEP)
    })

    it('drops the previous seat entries when the seat changes, before the next seat writes one', () => {
      const { session, prepare, run } = stageSession([choice, sheep])
      let response = run(() => session.performRoundEnd())
      expectWait(response, 0, 'choice')
      response = run(() => choose(session, response, 'test.wood'))
      expectWait(response, 1, 'animal-reorg')
      expect(undoHistorySeats(session)).toEqual([])
      expect(undoHistorySeats(restoreMidway(session, prepare))).toEqual([])
      expect(undoCommands(response)).toEqual([])
      const cancel = run(() => session.resolveChoice(1, 'cancel'))
      expect(cancel.ok).toBe(false)
      expect(waitingSeatOf(session)).toBe(1)
      expect(undoHistorySeats(session)).toEqual([])
      expectRefused(session, 'undoStep', NO_STEP)
      response = run(() => answer(session, session.getState()))
      expect(response.state.players[0]!.resources.wood).toBe(1)
      expectRefused(session, 'undoStep', NO_STEP)
    })

    it('lets a seat that answered a reorganization for another seat undo it while it still waits', () => {
      const { session, prepare, run } = stageSession([choice, sheep, choice])
      let response = run(() => session.performRoundEnd())
      response = run(() => choose(session, response, 'test.wood'))
      const reorg = expectWait(response, 1, 'animal-reorg')
      response = run(() => answer(session, response))
      expectWait(response, 1, 'confirm-player-switch')
      expect(undoCommands(response)).toEqual(['undoStep'])

      const restored = restoreMidway(session, prepare)
      response = restored.undoStep()
      expect(expectWait(response, 1, 'animal-reorg').request).toEqual(reorg.request)
      expectRefused(restored, 'undoStep', NO_STEP)

      response = run(() => session.undoStep())
      expect(expectWait(response, 1, 'animal-reorg').request).toEqual(reorg.request)
      expect(response.state.players[0]!.resources.wood).toBe(1)
      expectRefused(session, 'undoStep', NO_STEP)
    })

    it('stops a D159_ReedSeller seller from undoing the last buyer answer', () => {
      const session = reedSellerSession()
      expectWait(session.takeAction(0, 'forest'), 0, 'confirm-next-player')
      let response = session.takeAnytimeAction(0, SALE)
      for (const buyer of [1, 2, 3]) {
        while (response.interaction.stateId === 'wait' && response.interaction.request.kind === 'confirm-player-switch') {
          response = answer(session, response)
        }
        expectWait(response, buyer, 'choice')
        response = session.resolveChoice(buyer, 'decline')
      }
      expectWait(response, 0, 'confirm-next-player')
      expect(waitingSeatOf(session)).toBe(0)
      expect(response.state.players[0]!.resources).toMatchObject({ reed: 1, food: 6 })
      expect(undoCommands(response)).toEqual([])
      expectRefused(session, 'undoStep', NO_STEP)
      expectRefused(session, 'undoAction', NO_ACTION)

      const restored = restoreMidway(session)
      expect(undoCommands(restored.getState())).toEqual([])
      expectRefused(restored, 'undoStep', NO_STEP)
      expect(restored.getState().state.players[0]!.resources).toMatchObject({ reed: 1, food: 6 })
    })
  })

  describe('disclosure', () => {
    it('lets the first ordinary choice after a disclosure be undone back to the post-disclosure prompt', () => {
      const { session, reveal } = moonshineSession()
      expect(undoCommands(reveal)).toEqual([])
      expectRefused(session, 'undoStep', SEALED)
      expectRefused(session, 'undoAction', SEALED)

      const played = session.resolveChoice(0, 'play')
      expectWait(played, 0, 'confirm-next-player')
      expect(undoCommands(played)).toEqual(['undoStep'])
      assertUndoInvariants(session, played)

      const restored = restoreMidway(session)
      const back = restored.undoStep()
      expect(waitOf(back).sourceCard).toBe(MOONSHINE)
      expect(back.state.players[0]!.occupationPlayed).toEqual([])
      expectRefused(restored, 'undoStep', SEALED)

      const undone = session.undoStep()
      const prompt = waitOf(undone)
      expect(prompt.sourceCard).toBe(MOONSHINE)
      expect(prompt.promptParams).toEqual(waitOf(reveal).promptParams)
      expect(undone.state.pendingUndoBoundary).toBe(true)
      expect(undoCommands(undone)).toEqual([])
      expectRefused(session, 'undoStep', SEALED)
      expectRefused(session, 'undoAction', SEALED)
    })

    it('refuses undo at a farm prompt while the disclosure flag is set', () => {
      const { session } = moonshineSession()
      expect(session.state.pendingUndoBoundary).toBe(true)
      const before = JSON.stringify(session.getState().state)
      expectRefused(session, 'undoStep', SEALED)
      expect(JSON.stringify(session.getState().state)).toBe(before)
    })
  })

  describe('blocked prompts', () => {
    it('undoes a B138_ForestGuardian payment back to the payer action start from the window and the block', () => {
      const session = b138Session()
      let response = session.takeAction(1, 'forest')
      expectWait(response, 1, 'choice')
      expect(undoCommands(response)).toEqual(['undoStep', 'undoAction'])
      response = session.resolveChoice(1, 'continue')
      expectWait(response, 1, 'engine-blocked')

      const restored = restoreMidway(session)
      const fromRestored = restored.undoAction()
      expect(fromRestored.interaction.stateId).toBe('idle')
      expect(fromRestored.state.currentPlayerIndex).toBe(1)

      response = session.undoStep()
      expectWait(response, 1, 'choice')
      response = session.undoStep()
      expect(response.interaction.stateId).toBe('idle')
      expect(response.state.actionSpaces.find(space => space.id === 'forest')!.takenBy ?? []).toEqual([])
    })

    it('lets the waiting seat of a window addressed to another seat undo the top entry seat action', () => {
      const original = b138Session()
      expectWait(original.takeAction(1, 'forest'), 1, 'choice')
      const snapshot = JSON.parse(JSON.stringify(serializeSessionSnapshot(original.state, original)))
      storePaymentOwner(snapshot, original.state.players[0]!.id)
      const session = track(new GameSession(rehydrateState(snapshot)))
      let response = session.getState()
      expectWait(response, 0, 'choice')
      expect(undoCommands(response)).toEqual(['undoStep', 'undoAction'])

      response = session.resolveChoice(0, 'continue')
      expectWait(response, 0, 'engine-blocked')
      expect(undoCommands(response)).toEqual(['undoStep', 'undoAction'])
      assertUndoInvariants(session, response)

      response = session.undoAction()
      expect(response.interaction.stateId).toBe('idle')
      expect(response.state.currentPlayerIndex).toBe(1)
      expect(response.state.actionSpaces.find(space => space.id === 'forest')!.takenBy ?? []).toEqual([])
    })
  })

  describe('time boundaries', () => {
    it('seals an idle exchange at round end, so the first return-home prompt cannot reach it', () => {
      const { session, run } = stageSession([choice, null])
      giveFireplace(session, 2)
      let response = run(() => session.takeAnytimeAction(0, 'exchange'))
      response = run(() => session.resolveChoice(0, fireplaceTrade(response)))
      expect(response.interaction.stateId).toBe('idle')
      expect(undoCommands(response)).toEqual(['undoStep'])
      response = run(() => session.performRoundEnd())
      expectWait(response, 0, 'choice')
      expect(undoHistorySeats(session)).toEqual([])
      expect(undoCommands(response)).toEqual([])
      expectRefused(session, 'undoStep', NO_STEP)
      expect(response.state.players[0]!.resources.vegetable).toBe(0)
    })

    it('clears the disclosure flag when the next player is confirmed', () => {
      const { session } = moonshineSession()
      const passed = session.resolveChoice(0, 'pass')
      expectWait(passed, 0, 'confirm-next-player')
      expect(passed.state.pendingUndoBoundary).toBe(true)
      expectRefused(session, 'undoStep', SEALED)
      const next = session.resolveChoice(0, 'confirm')
      expect(next.interaction.stateId).toBe('idle')
      expect(next.state.currentPlayerIndex).toBe(1)
      expect(next.state.pendingUndoBoundary).toBe(false)
      expectRefused(session, 'undoStep', NO_STEP)
    })

    it('clears the disclosure flag when the round card is revealed', () => {
      const draw: StageFlow = id => ({ type: 'leaf', actionId: 'draw-ordinary-cards', actionContext: { cardType: 'occupation', count: 1 }, sourceCard: id })
      const { session, run } = stageSession([draw, null])
      const { round } = session.state
      const hand = session.state.players[0]!.occupationHand.length
      const response = run(() => session.performRoundEnd())
      expect(response.interaction.stateId).toBe('idle')
      expect(response.state.round).toBe(round + 1)
      expect(response.state.players[0]!.occupationHand).toHaveLength(hand + 1)
      expect(response.state.pendingUndoBoundary).toBe(false)
      expectRefused(session, 'undoStep', NO_STEP)
    })
  })

  describe('game over and dev commands', () => {
    it('refuses undo after the final score although the last seat answered the final harvest', () => {
      const session = track(createWorkSession({ seed: 14, options: { playerCount: 1 }, configure: state => {
        state.round = 14
        const player = state.players[0]!
        player.resources = { ...player.resources, food: 0, grain: 3 }
      } }))
      const run = observeUndo(session)
      const { response } = drive(session, run, run(() => startHarvestRoundEnd(session)),
        current => current.interaction.stateId === 'gameover')
      expect(response.state.gameOver).toBe(true)
      expect(undoAvailability(response)).toEqual({ undoCommands: [], historyLength: 0, hasActionStartSnapshot: false })
      expectRefused(session, 'undoStep', 'game is over')
      expectRefused(session, 'undoAction', 'game is over')
    })

    it('seals history when a dev command moves the waiting seat and keeps it otherwise', () => {
      const session = adoptiveParentsSession()
      let response = session.takeAction(1, 'forest')
      expectWait(response, 1, 'confirm-next-player')
      expect(undoCommands(response)).toEqual(['undoStep', 'undoAction'])

      const kept = restoreMidway(session)
      const round = kept.state.round
      response = kept.devSetRound(round + 2)
      expect(undoCommands(response)).toEqual(['undoStep', 'undoAction'])
      response = kept.undoAction()
      expect(response.ok, response.error).toBe(true)
      expect(response.state.round).toBe(round)

      expect(waitOf(session.resolveChoice(1, 'confirm')).playerIndex).toBe(0)
      const offerSeat = waitingSeatOf(session)
      expect(offerSeat).toBe(0)
      response = session.devSetCurrentPlayer(1)
      expect(waitingSeatOf(session)).toBe(offerSeat)
      expect(undoCommands(response)).toEqual(['undoStep', 'undoAction'])

      const idle = track(createWorkSession({ seed: 42 }))
      idle.takeAction(0, 'forest')
      response = idle.resolveChoice(0, 'confirm')
      expect(response.interaction.stateId).toBe('idle')
      response = idle.takeAction(1, 'clay-pit')
      expectWait(response, 1, 'confirm-next-player')
      response = idle.devSetCurrentPlayer(0)
      expect(waitingSeatOf(idle)).toBe(1)
      expect(undoCommands(response)).toEqual(['undoStep', 'undoAction'])
    })

    it('seals history when a dev command hands the idle turn to another seat', () => {
      const session = track(createWorkSession({ seed: 42, configure: state => {
        state.currentPlayerIndex = 0
        const player = state.players[0]!
        player.improvements = [FIREPLACE]
        state.availableMajorImprovements = state.availableMajorImprovements.filter(id => id !== FIREPLACE)
        player.resources.vegetable = 2
      } }))
      const run = observeUndo(session)
      let response = run(() => session.takeAnytimeAction(0, 'exchange'))
      response = run(() => session.resolveChoice(0, fireplaceTrade(response)))
      expect(response.interaction.stateId).toBe('idle')
      expect(response.state.players[0]!.resources.vegetable).toBe(0)
      expect(undoCommands(response)).toContain('undoStep')
      response = run(() => session.devSetCurrentPlayer(1))
      expect(waitingSeatOf(session)).toBe(1)
      expect(undoCommands(response)).toEqual([])
      expectRefused(session, 'undoStep', NO_STEP)
      response = run(() => session.devSetCurrentPlayer(0))
      expect(undoCommands(response)).toEqual([])
      expect(response.state.players[0]!.resources.vegetable).toBe(0)
    })

    it('keeps stored entries when loadState restores a cursor and drops them for a bare state', () => {
      const session = track(createWorkSession({ seed: 42 }))
      const placed = session.takeAction(0, 'forest')
      expectWait(placed, 0, 'confirm-next-player')
      const before = undoAvailability(placed)
      expect(before.undoCommands).toEqual(['undoStep', 'undoAction'])
      const saved = JSON.parse(JSON.stringify(serializeSessionSnapshot(session.state, session)))

      let response = session.loadState(rehydrateState(structuredClone(saved)))
      expect(undoAvailability(response)).toEqual(before)
      assertUndoInvariants(session, response)
      response = session.undoAction()
      expect(response.ok, response.error).toBe(true)
      expect(response.interaction.stateId).toBe('idle')
      expect(response.state.players[0]!.resources.wood).toBe(0)

      response = session.loadState(rehydrateState(structuredClone(saved)).state)
      expect(undoAvailability(response)).toEqual({ undoCommands: [], historyLength: 0, hasActionStartSnapshot: false })
      expectRefused(session, 'undoStep', NO_STEP)
    })
  })
})

function adoptiveParentsSession(): GameSession {
  return track(createWorkSession({ seed: 9201, configure: (state: GameState) => {
    state.currentPlayerIndex = 1
    state.round = 1
    const owner = state.players[0]! as PlayerState
    setActiveWorkerCount(owner, 1)
    setWorkersAtHome(state, owner, 0)
    const worker = owner.workers.find(candidate => candidate.isActive)!
    worker.isNewborn = true
    const fishing = state.actionSpaces.find(space => space.id === 'fishing')!
    fishing.takenBy = [{ playerId: owner.id, workerId: worker.id }] as typeof fishing.takenBy
    owner.occupationPlayed = ['A092_AdoptiveParents']
    owner.resources.food = 3
    const other = state.players[1]!
    setActiveWorkerCount(other, 1)
    setWorkersAtHome(state, other, 1)
  } }))
}
