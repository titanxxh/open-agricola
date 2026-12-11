import { describe, expect, it } from 'vitest'
import { createWorkSession } from './_helpers/session-fixtures'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { emptyResources } from '../../shared/contract/state-constants'
import type { CardEffect } from '../../shared/cards/card-effects'
import type { ActionFlow } from '../../shared/contract/types'
import type { GameSession, SessionResponse } from '../game/authoritative-session'

const ROUND_START_CHOICE = 'TEST_HarvestUndoBoundary_roundStartChoice'
const ROUND_START_PLOW = 'TEST_HarvestUndoBoundary_roundStartPlow'
const ROUND_START_PLOW_OR_FOOD = 'TEST_HarvestUndoBoundary_roundStartPlowOrFood'

const foodOrClay = (): ActionFlow => ({
  type: 'xor',
  children: [
    { type: 'leaf', actionId: 'gain', params: { food: 1 }, sourceCard: ROUND_START_CHOICE, choiceLabelKey: 'test.food' },
    { type: 'leaf', actionId: 'gain', params: { clay: 1 }, sourceCard: ROUND_START_CHOICE, choiceLabelKey: 'test.clay' },
  ],
})

const roundStartChoice: CardEffect = {
  id: ROUND_START_CHOICE,
  onRoundStart: () => ({ type: 'seq', children: [foodOrClay(), foodOrClay()] }),
}

const plow = (cardId: string): ActionFlow => ({ type: 'leaf', actionId: 'plow', sourceCard: cardId })

const roundStartPlow: CardEffect = {
  id: ROUND_START_PLOW,
  onRoundStart: () => ({ type: 'or', children: [plow(ROUND_START_PLOW)] }),
}

const roundStartPlowOrFood: CardEffect = {
  id: ROUND_START_PLOW_OR_FOOD,
  onRoundStart: () => ({
    type: 'or',
    children: [
      plow(ROUND_START_PLOW_OR_FOOD),
      { type: 'leaf', actionId: 'gain', params: { food: 1 }, sourceCard: ROUND_START_PLOW_OR_FOOD },
    ],
  }),
}

type Setup = {
  startPlayer?: number
  grain?: number[]
  wood?: number[]
  roundStartChoiceSeat?: number
  roundStartCard?: string
}

const createSession = ({
  startPlayer = 0,
  grain = [0, 0],
  wood = [0, 0],
  roundStartChoiceSeat,
  roundStartCard = ROUND_START_CHOICE,
}: Setup = {}) => createWorkSession({
  seed: 5401,
  options: { enableFarmersOfTheMoor: true, allowIncompleteFarmersOfTheMoorMinorDeal: true },
  cardImpls: {
    [ROUND_START_CHOICE]: { effect: roundStartChoice },
    [ROUND_START_PLOW]: { effect: roundStartPlow },
    [ROUND_START_PLOW_OR_FOOD]: { effect: roundStartPlowOrFood },
  },
  configure: state => {
    state.round = 4
    for (const space of state.actionSpaces) space.takenBy = []
    state.players.forEach((player, seat) => {
      player.resources = { ...emptyResources, food: grain[seat] ? 3 : 4, fuel: 2, grain: grain[seat] ?? 0, wood: wood[seat] ?? 0 }
      player.improvements = []
      player.minorPlayed = []
      player.occupationPlayed = seat === roundStartChoiceSeat ? [roundStartCard] : []
      player.cardStates = {}
      player.fields = []
      player.pastures = []
      player.farmTerrain = []
      player.sickWorkerIds = []
      player.startPlayer = seat === startPlayer
    })
  },
})

type Wait = Extract<SessionResponse['interaction'], { stateId: 'wait' }>

const waitOf = (response: SessionResponse): Wait => {
  expect(response.ok, response.error).toBe(true)
  if (response.interaction.stateId !== 'wait') throw new Error(`expected wait, got ${response.interaction.stateId}`)
  return response.interaction
}

const expectWait = (response: SessionResponse, playerIndex: number, kind: Wait['request']['kind']): Wait => {
  const wait = waitOf(response)
  expect({ playerIndex: wait.playerIndex, kind: wait.request.kind }).toEqual({ playerIndex, kind })
  return wait
}

const expectUndoSealed = (session: GameSession, response: SessionResponse) => {
  expect(response.interaction.allowedCommands).not.toContain('undoStep')
  expect(response.interaction.allowedCommands).not.toContain('undoAction')
  expect(response.historyLength).toBe(0)
  const undo = session.undoStep()
  expect(undo.ok).toBe(false)
  expect(undo.error).toBe('cannot undo past boundary')
}

const expectOwnUndo = (response: SessionResponse) => {
  expect(response.interaction.allowedCommands).toContain('undoStep')
}

const startHarvest = (session: GameSession): SessionResponse => {
  for (const player of session.state.players) markAllWorkersUsed(session.state, player)
  session.loadState(session.state)
  return session.performRoundEnd()
}

const heat = (session: GameSession, playerIndex: number) =>
  session.resolveChoice(playerIndex, 'confirm', { fuelUsed: 2, selections: [] })

const feed = (session: GameSession, playerIndex: number) =>
  session.resolveChoice(playerIndex, 'confirm', { selections: [] })

const skip = (session: GameSession, playerIndex: number) => session.resolveChoice(playerIndex, '__skip__')

const openWoodExchange = (session: GameSession, playerIndex: number) => {
  const wait = waitOf(session.takeAnytimeAction(playerIndex, 'exchange'))
  if (wait.request.kind !== 'choice') throw new Error('expected the exchange choice')
  const recipe = wait.request.options.find(option => option.sourceCard === '__basic__')
  if (!recipe) throw new Error('expected the wood recipe')
  return { wait, value: `bulk:${recipe.value.split(':')[1]}=1` }
}

const exchangeWood = (session: GameSession, playerIndex: number) =>
  session.resolveChoice(playerIndex, openWoodExchange(session, playerIndex).value)

const pickFirst = (session: GameSession, wait: Wait) => {
  if (wait.request.kind !== 'choice') throw new Error(`expected choice, got ${wait.request.kind}`)
  return session.resolveChoice(wait.playerIndex, wait.request.options[0]!.value)
}

const revealedRounds = (response: SessionResponse) => response.state.events
  .flatMap(event => event.type === 'action.revealed' ? [event.roundSlot] : [])

describe('harvest undo boundaries', () => {
  it('seals a post-reap window answer once another seat waits next', () => {
    const session = createSession({ wood: [1, 1] })
    try {
      let response = startHarvest(session)
      expectWait(response, 0, 'choice')
      response = skip(session, 0)
      expectWait(response, 1, 'choice')
      expectUndoSealed(session, response)

      response = skip(session, 1)
      expectWait(response, 0, 'heating')
      expectUndoSealed(session, response)
    } finally { session.dispose() }
  })

  it('seals a post-reap window that closes itself after the last anytime action', () => {
    const session = createSession({ wood: [1, 1] })
    try {
      let response = startHarvest(session)
      expectWait(response, 0, 'choice')
      response = exchangeWood(session, 0)
      expect(response.state.players[0]!.resources).toMatchObject({ wood: 0, fuel: 3 })
      expectWait(response, 1, 'choice')
      expectUndoSealed(session, response)

      response = exchangeWood(session, 1)
      expect(response.state.players[1]!.resources).toMatchObject({ wood: 0, fuel: 3 })
      expectWait(response, 0, 'heating')
      expectUndoSealed(session, response)
    } finally { session.dispose() }
  })

  it('keeps a seat undo when its post-reap window closes into its own prompt', () => {
    const session = createSession({ wood: [1, 0] })
    try {
      let response = startHarvest(session)
      expectWait(response, 0, 'choice')
      const { wait: exchange, value } = openWoodExchange(session, 0)
      response = session.resolveChoice(0, value)
      expectWait(response, 0, 'heating')
      expectOwnUndo(response)

      response = session.undoStep()
      expect(expectWait(response, 0, 'choice').request).toEqual(exchange.request)
      expect(response.state.players[0]!.resources).toMatchObject({ wood: 1, fuel: 2 })
    } finally { session.dispose() }
  })

  it('keeps a seat undo of its own feeding and seals it once the queue reaches the next seat', () => {
    const session = createSession({ grain: [1, 1] })
    try {
      let response = startHarvest(session)
      expectWait(response, 0, 'feed')
      response = feed(session, 0)
      expectWait(response, 0, 'heating')
      expectOwnUndo(response)
      response = session.undoStep()
      expectWait(response, 0, 'feed')
      expect(response.state.players[0]!.resources).toMatchObject({ food: 0, grain: 1, begging: 0 })

      response = feed(session, 0)
      expectWait(response, 0, 'heating')
      response = heat(session, 0)
      expectWait(response, 1, 'feed')
      expectUndoSealed(session, response)
      expect(response.state.events.filter(event => event.type === 'harvest.heated')).toHaveLength(1)

      response = feed(session, 1)
      expectWait(response, 1, 'heating')
      expectOwnUndo(response)
      response = session.undoStep()
      expectWait(response, 1, 'feed')
      expectUndoSealed(session, response)
    } finally { session.dispose() }
  })

  it('seals the harvest when the next round first prompts another seat (#2194)', () => {
    const session = createSession({ roundStartChoiceSeat: 0, wood: [1, 0] })
    try {
      let response = startHarvest(session)
      expectWait(response, 0, 'choice')
      response = skip(session, 0)
      expectWait(response, 0, 'heating')
      response = heat(session, 0)
      expectWait(response, 1, 'heating')
      response = heat(session, 1)

      const prompt = expectWait(response, 0, 'choice')
      expect(response.state.round).toBe(5)
      expect(revealedRounds(response)).toContain(5)
      expectUndoSealed(session, response)

      const { wait: exchange, value } = openWoodExchange(session, 0)
      response = session.resolveChoice(0, value)
      expect(response.ok, response.error).toBe(true)
      expect(response.state.players[0]!.resources).toMatchObject({ wood: 0, fuel: 1 })

      response = session.undoStep()
      expect(expectWait(response, 0, 'choice').request).toEqual(exchange.request)
      response = session.undoStep()
      expect(expectWait(response, 0, 'choice').request).toEqual(prompt.request)
      expect(response.state.players[0]!.resources).toMatchObject({ wood: 1, fuel: 0 })
      expect(response.state.round).toBe(5)
      expectUndoSealed(session, response)
    } finally { session.dispose() }
  })

  it('seals the round card reveal for the seat that answered last in the harvest', () => {
    const session = createSession({ startPlayer: 1, roundStartChoiceSeat: 0 })
    try {
      let response = startHarvest(session)
      expectWait(response, 1, 'heating')
      response = heat(session, 1)
      expectWait(response, 0, 'heating')
      response = heat(session, 0)

      const first = expectWait(response, 0, 'choice')
      expect(response.state.round).toBe(5)
      expect(revealedRounds(response)).toContain(5)
      expectUndoSealed(session, response)

      response = pickFirst(session, first)
      expectWait(response, 0, 'choice')
      expect(response.state.players[0]!.resources.food).toBe(1)
      expectOwnUndo(response)
      response = session.undoStep()
      expect(expectWait(response, 0, 'choice').request).toEqual(first.request)
      expect(response.state.players[0]!.resources.food).toBe(0)
      expect(response.state.round).toBe(5)
      expectUndoSealed(session, response)
    } finally { session.dispose() }
  })

  it('keeps the reveal sealed when the first prompt is a farm selection inside a branch', () => {
    const session = createSession({ startPlayer: 1, roundStartChoiceSeat: 0, roundStartCard: ROUND_START_PLOW })
    try {
      let response = startHarvest(session)
      response = heat(session, 1)
      response = heat(session, 0)

      const prompt = expectWait(response, 0, 'farm-select')
      expect(response.state.round).toBe(5)
      expectUndoSealed(session, response)
      expect(session.getInteraction()).toMatchObject({ stateId: 'wait', playerIndex: 0, request: prompt.request })
      expect(session.state.round).toBe(5)
    } finally { session.dispose() }
  })

  it('keeps a seat undo from a farm selection back to its own branch choice after the reveal', () => {
    const session = createSession({ startPlayer: 1, roundStartChoiceSeat: 0, roundStartCard: ROUND_START_PLOW_OR_FOOD })
    try {
      let response = startHarvest(session)
      response = heat(session, 1)
      response = heat(session, 0)

      const branch = expectWait(response, 0, 'choice')
      expectUndoSealed(session, response)
      response = pickFirst(session, branch)
      expectWait(response, 0, 'farm-select')

      response = session.undoStep()
      expect(expectWait(response, 0, 'choice').request).toEqual(branch.request)
      expect(response.state.round).toBe(5)
      expectUndoSealed(session, response)
    } finally { session.dispose() }
  })
})
