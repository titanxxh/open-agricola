import { describe, expect, it } from 'vitest'
import { GameSession, type SessionResponse } from '../game/authoritative-session'
import { requireActiveCardRegistry } from '../../shared/cards/active-registry'
import { authoritativeCommandKey } from '../../shared/contract/authoritative-command'
import { emptyResources } from '../../shared/contract/state-constants'
import type { FarmTilePosition, GameState } from '../../shared/contract/types'
import { markAllWorkersUsed, setWorkersAtHome } from '../../shared/domain/player'
import { rehydrateState, serializeSessionSnapshot } from '../../shared/session/serialization'
import { confirmNextPlayer, confirmPlayerSwitch } from './_helpers/pending-confirms'
import { createWorkSession } from './_helpers/session-fixtures'

const FILLER = '__test_placeholder__'
const MONK = 'CFL034_FranciscanMonk'
const MONK_EXCHANGE = `${MONK}-exchange`
const MONK_DISCARD = 'C004_WritingBoards'
const MONK_DRAW = 'A119_FirewoodCollector'
const MOONSHINE = 'B003_Moonshine'
const OPEN_AIR_FARMER = 'B149_OpenAirFarmer'
const PUBLICAN = 'A132_Publican'
const FIREPLACE = 'Major_Fireplace1'
const PLOW_TURN = '__undo_extra_turn_plow__'
const PLOW_TURN_FOOD = 7
const RETIRED_KEY = 'hadChoicePending'
const UNDO_COMMANDS = ['undoStep', 'undoAction'] as const

type UndoCommand = typeof UNDO_COMMANDS[number]
type Wait = Extract<SessionResponse['interaction'], { stateId: 'wait' }>
type Configure = (state: GameState) => void
type Step = [label: string, run: (session: GameSession, previous: SessionResponse) => SessionResponse]

const createSession = (configure: Configure, playerCount = 2): GameSession => createWorkSession({
  seed: 2198,
  options: { playerCount },
  configure: (state) => {
    state.round = 4
    state.currentPlayerIndex = 0
    for (const space of state.actionSpaces) space.takenBy = []
    for (const player of state.players) {
      player.resources = { ...emptyResources, food: 5 }
      player.minorHand = [FILLER]
      player.occupationHand = [FILLER]
      player.minorPlayed = []
      player.occupationPlayed = []
      player.improvements = []
      player.cardStates = {}
    }
    configure(state)
  },
})

const waitOf = (response: SessionResponse): Wait => {
  if (response.interaction.stateId !== 'wait') {
    throw new Error(`expected a waiting interaction, got ${response.interaction.stateId}`)
  }
  return response.interaction
}

const optionsOf = (response: SessionResponse) => {
  const request = waitOf(response).request
  return 'options' in request ? request.options ?? [] : []
}

const optionLabelled = (response: SessionResponse, labelKey: string): string => {
  const option = optionsOf(response).find(candidate => candidate.labelKey === labelKey)
  if (!option) throw new Error(`no option labelled ${labelKey}`)
  return option.value
}

const firstTile = (response: SessionResponse): FarmTilePosition => {
  const request = waitOf(response).request
  const tile = request.kind === 'farm-select' && 'selectableTiles' in request.farm
    ? request.farm.selectableTiles[0]
    : undefined
  if (!tile) throw new Error(`no selectable tile in ${request.kind}`)
  return tile
}

const firstSowableField = (response: SessionResponse): FarmTilePosition => {
  const request = waitOf(response).request
  const field = request.kind === 'farm-select' && request.farm.farmType === 'sow'
    ? request.farm.selectableFields[0]
    : undefined
  if (!field) throw new Error(`no sowable field in ${request.kind}`)
  return field.tile
}

const cookOne = (session: GameSession, previous: SessionResponse): SessionResponse => {
  const recipe = optionsOf(previous).find(option => option.sourceCard === FIREPLACE)
  if (!recipe) throw new Error('no Fireplace recipe')
  return session.resolveChoice(waitOf(previous).playerIndex, `bulk:${recipe.value.split(':')[1]}=1`)
}

const feedWithoutConversion = (session: GameSession, previous: SessionResponse): SessionResponse => {
  const wait = waitOf(previous)
  if (wait.request.kind !== 'feed') throw new Error(`expected feeding, got ${wait.request.kind}`)
  return session.resolveChoice(wait.playerIndex, 'confirm', { selections: [] })
}

const snapshotOf = (session: GameSession): string =>
  JSON.stringify(serializeSessionSnapshot(session.state, session))

const copyOf = (session: GameSession): GameSession =>
  new GameSession(rehydrateState(JSON.parse(snapshotOf(session))))

const snapshotWithoutRetiredKey = (session: GameSession): string =>
  JSON.stringify(JSON.parse(snapshotOf(session), (key, value: unknown) => (key === RETIRED_KEY ? undefined : value)))

const storedHistoryOf = (snapshot: string) => rehydrateState(JSON.parse(snapshot)).sessionCursor?.history ?? []

const offerPlowTurnAtFood = (session: GameSession): GameSession => {
  session.withCtx(() => requireActiveCardRegistry('undo judgment extra turn').setEffect({
    id: PLOW_TURN,
    contributeExtraTurn: (_state, player) => player.resources.food >= PLOW_TURN_FOOD
      ? { type: 'or', children: [{ type: 'leaf', actionId: 'plow', sourceCard: PLOW_TURN }] }
      : undefined,
  }))
  return session
}

const offers = (response: SessionResponse, command: UndoCommand): boolean =>
  response.interaction.allowedCommands.includes(command)

const expectUndoAgreement = (session: GameSession, response: SessionResponse, label: string): void => {
  expect(response.historyLength > 0, `${label}: historyLength ${response.historyLength}`).toBe(offers(response, 'undoStep'))
  expect(response.hasActionStartSnapshot, `${label}: hasActionStartSnapshot`).toBe(offers(response, 'undoAction'))
  for (const command of UNDO_COMMANDS) {
    if (offers(response, command)) {
      const copy = copyOf(session)
      try {
        const undone = copy[command]()
        expect(undone.ok, `${label}: offered ${command} answered ${undone.error}`).toBe(true)
      } finally {
        copy.dispose()
      }
      continue
    }
    const before = snapshotOf(session)
    const refused = session[command]()
    expect(refused.ok, `${label}: ${command} is not offered but was executed`).toBe(false)
    expect(snapshotOf(session) === before, `${label}: refused ${command} changed the session`).toBe(true)
  }
}

const sweep = (session: GameSession, steps: Step[]): void => {
  try {
    let response = session.getState()
    expectUndoAgreement(session, response, 'start')
    for (const [label, run] of steps) {
      response = run(session, response)
      expect(response.ok, `${label}: ${response.error}`).toBe(true)
      expectUndoAgreement(session, response, label)
    }
  } finally {
    session.dispose()
  }
}

const farmExpansion: Configure = (state) => {
  Object.assign(state.players[0]!.resources, { wood: 9, reed: 2 })
}

const cooking: Configure = (state) => {
  state.players[0]!.improvements = [FIREPLACE]
  state.players[0]!.resources.vegetable = 3
}

const publican: Configure = (state) => {
  state.round = 1
  state.currentPlayerIndex = 1
  state.roundActionOrder = state.roundActionOrder.map(() => null)
  state.roundActionOrder[0] = 'grain-utilization'
  state.players[0]!.occupationPlayed = [PUBLICAN]
  state.players[0]!.resources.grain = 3
  state.players[1]!.resources.grain = 2
  state.players[1]!.fields = [{ row: 0, col: 0, stacks: [] }, { row: 0, col: 1, stacks: [] }]
}

const harvest = (round: number): Configure => (state) => {
  state.round = round
  state.players[0]!.improvements = [FIREPLACE]
  Object.assign(state.players[0]!.resources, { food: 1, vegetable: 2, grain: 1 })
  Object.assign(state.players[1]!.resources, { food: 1, grain: 1 })
  for (const player of state.players) markAllWorkersUsed(state, player)
}

const monkAtPlow: Configure = (state) => {
  state.players[0]!.occupationPlayed = [MONK]
  state.players[0]!.minorHand = ['A016_RammedClay', MONK_DISCARD]
  state.ordinaryCardDecks.occupation = [MONK_DRAW, 'A131_CraftTeacher']
}

const plowTurnAfterCooking: Configure = (state) => {
  const player = state.players[0]!
  player.minorPlayed = [PLOW_TURN]
  player.improvements = [FIREPLACE]
  player.resources.vegetable = 3
  setWorkersAtHome(state, player, 0)
}

const plowTurnAfterDraw: Configure = (state) => {
  monkAtPlow(state)
  plowTurnAfterCooking(state)
}

const harvestSteps: Step[] = [
  ['end the round', session => session.performRoundEnd()],
  ['skip the post-reap window', (session, previous) => session.resolveChoice(waitOf(previous).playerIndex, '__skip__')],
  ['open the exchange while feeding', session => session.takeAnytimeAction(0, 'exchange')],
  ['cook a vegetable', cookOne],
  ['seat 0 feeds', feedWithoutConversion],
  ['seat 1 feeds', feedWithoutConversion],
]

const stepsToRoomPrompt: Step[] = [
  ['take farm expansion', session => session.takeAction(0, 'farm-expansion')],
  ['choose rooms', (session, previous) => session.resolveChoice(0, optionLabelled(previous, 'actions.construct.name'))],
]

const stepsToPlowPromptAfterDraw: Step[] = [
  ['take farmland', session => session.takeAction(0, 'farmland')],
  ['open the Franciscan Monk exchange', session => session.takeAnytimeAction(0, MONK_EXCHANGE)],
  ['discard a minor improvement and draw', session => session.resolveChoice(0, MONK_DISCARD)],
]

const monkSteps: Step[] = [
  ...stepsToPlowPromptAfterDraw,
  ['plow', (session, previous) => session.commitSelectionChoice(0, { tile: firstTile(previous) })],
  ['confirm the next player', session => confirmNextPlayer(session)],
]

const flows: Array<[name: string, configure: Configure, steps: Step[]]> = [
  ['an action with nested choices and farm selections', farmExpansion, [
    ...stepsToRoomPrompt,
    ['build a room', (session, previous) => session.commitSelectionChoice(0, { rooms: [firstTile(previous)] })],
    ['choose stables', (session, previous) => session.resolveChoice(0, optionLabelled(previous, 'actions.stables.name'))],
    ['build a stable', (session, previous) => session.commitSelectionChoice(0, { stables: [firstTile(previous)] })],
    ['confirm the next player', session => confirmNextPlayer(session)],
    ['seat 1 takes wood', session => session.takeAction(1, 'forest')],
    ['confirm the next player', session => confirmNextPlayer(session)],
  ]],
  ['an anytime action while idle and at a farm prompt', cooking, [
    ['open the exchange while idle', session => session.takeAnytimeAction(0, 'exchange')],
    ['cook a vegetable', cookOne],
    ['take farmland', session => session.takeAction(0, 'farmland')],
    ['open the exchange at the plow prompt', session => session.takeAnytimeAction(0, 'exchange')],
    ['cook a vegetable', cookOne],
    ['plow', (session, previous) => session.commitSelectionChoice(0, { tile: firstTile(previous) })],
    ['confirm the next player', session => confirmNextPlayer(session)],
  ]],
  ['a prompt handed to the other seat and back', publican, [
    ['seat 1 takes grain utilization', session => session.takeAction(1, 'grain-utilization')],
    ['hand over to the Publican owner', session => confirmPlayerSwitch(session)],
    ['the Publican owner gives grain', (session, previous) => session.resolveChoice(0, optionsOf(previous)[0]!.value)],
    ['hand back to the sowing seat', session => confirmPlayerSwitch(session)],
    ['sow', (session, previous) => session.commitSelectionChoice(1, { crops: [{ ...firstSowableField(previous), crop: 'grain' }] })],
    ['confirm the next player', session => confirmNextPlayer(session)],
  ]],
  ['a harvest with feeding', harvest(4), harvestSteps],
  ['a draw disclosed at a farm prompt', monkAtPlow, monkSteps],
  ['the final harvest into game over', harvest(14), harvestSteps],
]

const retiredKeyCases: Array<[
  command: UndoCommand,
  name: string,
  configure: Configure,
  steps: Step[],
  expected: { error?: string; keptEntries: number },
]> = [
  ['undoStep', 'a farm prompt reached through a chooser', farmExpansion, stepsToRoomPrompt, { keptEntries: 1 }],
  ['undoAction', 'a farm prompt reached through a chooser', farmExpansion, stepsToRoomPrompt, { keptEntries: 0 }],
  ['undoStep', 'a farm prompt after a disclosed draw', monkAtPlow, stepsToPlowPromptAfterDraw,
    { error: 'cannot undo past boundary', keptEntries: 3 }],
  ['undoAction', 'a farm prompt after a disclosed draw', monkAtPlow, stepsToPlowPromptAfterDraw,
    { error: 'cannot undo past boundary', keptEntries: 3 }],
]

const retiredKeyValues: Array<[name: string, valueOf: (entry: { actionStart: boolean }) => boolean]> = [
  ['the values older saves carry', entry => !entry.actionStart],
  ['the opposite values', entry => entry.actionStart],
]

describe('undo judgment', () => {
  it('refuses undoStep at a farm prompt after a Franciscan Monk draw', () => {
    const session = createSession(monkAtPlow)
    try {
      expect(session.takeAction(0, 'farmland').ok).toBe(true)
      expect(session.takeAnytimeAction(0, MONK_EXCHANGE).ok).toBe(true)
      const drawn = session.resolveChoice(0, MONK_DISCARD)
      expect(drawn.ok, drawn.error).toBe(true)
      expect(waitOf(drawn)).toMatchObject({ promptKey: 'ui.interactionPlowSelect', request: { kind: 'farm-select' } })
      expect(drawn.interaction.allowedCommands).not.toContain('undoStep')
      expect(drawn.interaction.allowedCommands).not.toContain('undoAction')
      expect(drawn.historyLength).toBe(0)
      expect(drawn.hasActionStartSnapshot).toBe(false)

      const facts = () => ({
        minorHand: [...session.state.players[0]!.minorHand],
        occupationHand: [...session.state.players[0]!.occupationHand],
        deck: [...session.state.ordinaryCardDecks.occupation],
        resources: session.state.players.map(player => ({ ...player.resources })),
        fields: session.state.players[0]!.fields.length,
      })
      const before = facts()
      expect(before).toMatchObject({
        minorHand: ['A016_RammedClay'],
        occupationHand: [FILLER, MONK_DRAW],
        deck: ['A131_CraftTeacher'],
      })
      const snapshot = snapshotOf(session)

      for (const command of UNDO_COMMANDS) {
        const refused = session[command]()
        expect({ command, ok: refused.ok, error: refused.error })
          .toEqual({ command, ok: false, error: 'cannot undo past boundary' })
        expect(waitOf(refused).promptKey).toBe('ui.interactionPlowSelect')
        expect(facts()).toEqual(before)
        expect(snapshotOf(session) === snapshot, `${command} changed the session`).toBe(true)
      }

      const plowed = session.commitSelectionChoice(0, { tile: firstTile(drawn) })
      expect(plowed.ok, plowed.error).toBe(true)
      expect(plowed.state.players[0]!.fields).toHaveLength(1)
    } finally {
      session.dispose()
    }
  })

  it('reports and offers no undo once the game is over', () => {
    const session = createSession(harvest(14))
    try {
      let response = session.getState()
      for (const [label, run] of harvestSteps) {
        response = run(session, response)
        expect(response.ok, `${label}: ${response.error}`).toBe(true)
      }
      expect(response.state.gameOver).toBe(true)
      expect(response.interaction).toMatchObject({ stateId: 'gameover', allowedCommands: [] })
      expect({ historyLength: response.historyLength, hasActionStartSnapshot: response.hasActionStartSnapshot })
        .toEqual({ historyLength: 0, hasActionStartSnapshot: false })

      for (const command of UNDO_COMMANDS) {
        const refused = session[command]()
        expect({
          command,
          ok: refused.ok,
          error: refused.error,
          allowedCommands: refused.interaction.allowedCommands,
          historyLength: refused.historyLength,
          hasActionStartSnapshot: refused.hasActionStartSnapshot,
        }).toEqual({
          command,
          ok: false,
          error: 'game is over',
          allowedCommands: [],
          historyLength: 0,
          hasActionStartSnapshot: false,
        })
      }
    } finally {
      session.dispose()
    }
  })

  it('hides an undoAction held in failed-command memory while a fallback scope is active', () => {
    const session = createSession((state) => {
      state.round = 1
      state.players[0]!.minorHand = [MOONSHINE]
      state.players[0]!.occupationHand = [OPEN_AIR_FARMER]
      state.players[0]!.resources.food = 2
      state.players[0]!.supplyTokensConsumed = { stable: 3 }
    }, 4)
    try {
      let response = session.takeAction(0, 'meeting-place')
      const improvement = optionsOf(response).find(option => option.value.startsWith('action-improvement-'))
      if (improvement) response = session.resolveChoice(0, improvement.value)
      if (waitOf(response).sourceCard !== MOONSHINE) response = session.resolveChoice(0, MOONSHINE)
      expect(waitOf(response).sourceCard).toBe(MOONSHINE)
      const blocked = session.resolveChoice(0, 'play')
      expect(blocked.ok, blocked.error).toBe(true)
      expect(waitOf(blocked).request.kind).toBe('engine-blocked')
      expect(blocked.interaction.allowedCommands).toEqual(['undoStep', 'undoAction'])
      expect(blocked.hasActionStartSnapshot).toBe(true)

      const memory = session as unknown as {
        rememberFailedAuthoritativeCommand(command: { type: string; key: string }): void
      }
      session.withCtx(() => memory.rememberFailedAuthoritativeCommand({
        type: 'undoAction',
        key: authoritativeCommandKey('undoAction', null, {}),
      }))

      const remembered = session.getState()
      expect(waitOf(remembered).request.kind).toBe('engine-blocked')
      expect(remembered.interaction.allowedCommands).toEqual(['undoStep'])
      expect(remembered.hasActionStartSnapshot).toBe(false)
      const snapshot = snapshotOf(session)
      const refused = session.undoAction()
      expect({ ok: refused.ok, error: refused.error })
        .toEqual({ ok: false, error: 'command unavailable until game state changes' })
      expect(snapshotOf(session) === snapshot, 'the refused undoAction changed the session').toBe(true)
    } finally {
      session.dispose()
    }
  })

  it.each(flows)('offers exactly the undo commands that execute during %s', (_name, configure, steps) => {
    sweep(createSession(configure), steps)
  })

  it('keeps undoStep and undoAction at a farm prompt when nothing was disclosed', () => {
    const session = createSession(farmExpansion)
    try {
      const chooser = session.takeAction(0, 'farm-expansion')
      expect(waitOf(chooser)).toMatchObject({ promptKey: 'ui.interactionFarmExpansionSelect', request: { kind: 'choice' } })
      const rooms = session.resolveChoice(0, optionLabelled(chooser, 'actions.construct.name'))
      expect(waitOf(rooms)).toMatchObject({ promptKey: 'ui.interactionRoomSelect', request: { kind: 'farm-select' } })
      expect(rooms.interaction.allowedCommands).toEqual(expect.arrayContaining([...UNDO_COMMANDS]))

      const backAtChooser = session.undoStep()
      expect(backAtChooser.ok, backAtChooser.error).toBe(true)
      expect(waitOf(backAtChooser)).toMatchObject({ promptKey: 'ui.interactionFarmExpansionSelect', request: { kind: 'choice' } })
      expect(backAtChooser.historyLength).toBe(1)

      session.resolveChoice(0, optionLabelled(backAtChooser, 'actions.construct.name'))
      const built = session.commitSelectionChoice(0, { rooms: [firstTile(rooms)] })
      expect(built.ok, built.error).toBe(true)
      expect(built.state.players[0]).toMatchObject({ rooms: 3, resources: { wood: 4, reed: 0 } })
      const stables = session.resolveChoice(0, optionLabelled(built, 'actions.stables.name'))
      expect(waitOf(stables)).toMatchObject({ promptKey: 'ui.interactionStableSelect', request: { kind: 'farm-select' } })

      const backAfterRoom = session.undoStep()
      expect(backAfterRoom.ok, backAfterRoom.error).toBe(true)
      expect(waitOf(backAfterRoom)).toMatchObject({ promptKey: 'ui.interactionFarmExpansionSelect', request: { kind: 'choice' } })
      expect(backAfterRoom.state.players[0]).toMatchObject({ rooms: 3, resources: { wood: 4, reed: 0 } })
      expect(backAfterRoom.historyLength).toBe(3)

      const stablesAgain = session.resolveChoice(0, optionLabelled(backAfterRoom, 'actions.stables.name'))
      expect(waitOf(stablesAgain).promptKey).toBe('ui.interactionStableSelect')
      const atStart = session.undoAction()
      expect(atStart.ok, atStart.error).toBe(true)
      expect(atStart.interaction.stateId).toBe('idle')
      expect(atStart.state.players[0]).toMatchObject({ rooms: 2, resources: { wood: 9, reed: 2 } })
      expect(atStart.state.actionSpaces.find(space => space.id === 'farm-expansion')?.takenBy).toEqual([])
      expect({ historyLength: atStart.historyLength, hasActionStartSnapshot: atStart.hasActionStartSnapshot })
        .toEqual({ historyLength: 0, hasActionStartSnapshot: false })
    } finally {
      session.dispose()
    }
  })

  it('steps back from an untouched extra-turn offer at a farm prompt to the step before it', () => {
    const session = offerPlowTurnAtFood(createSession(plowTurnAfterCooking))
    try {
      const exchange = session.takeAnytimeAction(0, 'exchange')
      expect(waitOf(exchange).promptKey).toBe('ui.interactionExchangeChoice')
      const offered = cookOne(session, exchange)
      expect(offered.ok, offered.error).toBe(true)
      expect(waitOf(offered)).toMatchObject({
        promptKey: 'ui.interactionPlowSelect',
        sourceCard: PLOW_TURN,
        request: { kind: 'farm-select' },
      })
      expect(offered.state.players[0]!.resources).toMatchObject({ food: 7, vegetable: 2 })
      expect(offered.interaction.allowedCommands).toEqual(expect.arrayContaining([...UNDO_COMMANDS]))
      expect(offered.historyLength).toBe(3)

      const backAtExchange = session.undoStep()
      expect(backAtExchange.ok, backAtExchange.error).toBe(true)
      expect(waitOf(backAtExchange)).toMatchObject({ promptKey: 'ui.interactionExchangeChoice', request: { kind: 'choice' } })
      expect(backAtExchange.state.players[0]!.resources).toMatchObject({ food: 5, vegetable: 3 })
      expect(backAtExchange.historyLength).toBe(1)

      const idle = session.undoStep()
      expect(idle.ok, idle.error).toBe(true)
      expect(idle.interaction.stateId).toBe('idle')
      expect(idle.historyLength).toBe(0)

      const offeredAgain = cookOne(session, session.takeAnytimeAction(0, 'exchange'))
      expect(waitOf(offeredAgain)).toMatchObject({ promptKey: 'ui.interactionPlowSelect', sourceCard: PLOW_TURN })
      const plowed = session.commitSelectionChoice(0, { tile: firstTile(offeredAgain) })
      expect(plowed.ok, plowed.error).toBe(true)
      expect(plowed.state.players[0]!.fields).toHaveLength(1)
    } finally {
      session.dispose()
    }
  })

  it('steps back from an untouched extra-turn offer to the first prompt after a draw and keeps the draw', () => {
    const session = offerPlowTurnAtFood(createSession(plowTurnAfterDraw))
    try {
      const exchange = session.takeAnytimeAction(0, 'exchange')
      expect(session.takeAnytimeAction(0, MONK_EXCHANGE).ok).toBe(true)
      const drawn = session.resolveChoice(0, MONK_DISCARD)
      expect(drawn.ok, drawn.error).toBe(true)
      expect(waitOf(drawn).promptKey).toBe('ui.interactionExchangeChoice')
      const offered = cookOne(session, exchange)
      expect(offered.ok, offered.error).toBe(true)
      expect(waitOf(offered)).toMatchObject({
        promptKey: 'ui.interactionPlowSelect',
        sourceCard: PLOW_TURN,
        request: { kind: 'farm-select' },
      })
      expect(offered.interaction.allowedCommands).toEqual(expect.arrayContaining([...UNDO_COMMANDS]))
      expect({ historyLength: offered.historyLength, hasActionStartSnapshot: offered.hasActionStartSnapshot })
        .toEqual({ historyLength: 2, hasActionStartSnapshot: true })

      const facts = () => ({
        minorHand: [...session.state.players[0]!.minorHand],
        occupationHand: [...session.state.players[0]!.occupationHand],
        deck: [...session.state.ordinaryCardDecks.occupation],
        resources: { ...session.state.players[0]!.resources },
      })
      const before = facts()
      expect(before).toMatchObject({
        minorHand: ['A016_RammedClay'],
        occupationHand: [FILLER, MONK_DRAW],
        deck: ['A131_CraftTeacher'],
        resources: { food: 7, vegetable: 2 },
      })

      const offeredAgain = session.undoAction()
      expect(offeredAgain.ok, offeredAgain.error).toBe(true)
      expect(waitOf(offeredAgain)).toMatchObject({ promptKey: 'ui.interactionPlowSelect', sourceCard: PLOW_TURN })
      expect(facts()).toEqual(before)

      const backAtExchange = session.undoStep()
      expect(backAtExchange.ok, backAtExchange.error).toBe(true)
      expect(waitOf(backAtExchange)).toMatchObject({ promptKey: 'ui.interactionExchangeChoice', request: { kind: 'choice' } })
      expect(backAtExchange.state.pendingUndoBoundary).toBe(true)
      expect(facts()).toEqual({ ...before, resources: { ...before.resources, food: 5, vegetable: 3 } })
      const snapshot = snapshotOf(session)
      for (const command of UNDO_COMMANDS) {
        const refused = session[command]()
        expect({ command, ok: refused.ok, error: refused.error })
          .toEqual({ command, ok: false, error: 'cannot undo past boundary' })
        expect(snapshotOf(session) === snapshot, `${command} changed the session`).toBe(true)
      }

      const offeredAfterUndo = cookOne(session, backAtExchange)
      expect(waitOf(offeredAfterUndo)).toMatchObject({ promptKey: 'ui.interactionPlowSelect', sourceCard: PLOW_TURN })
      expect(facts()).toEqual(before)
      const plowed = session.commitSelectionChoice(0, { tile: firstTile(offeredAfterUndo) })
      expect(plowed.ok, plowed.error).toBe(true)
      expect(plowed.state.players[0]!.fields).toHaveLength(1)
    } finally {
      session.dispose()
    }
  })

  it.each(retiredKeyCases)('runs %s at %s the same with and without the retired hadChoicePending key', (command, _name, configure, steps, expected) => {
    const session = createSession(configure)
    const restored: GameSession[] = []
    try {
      let response = session.getState()
      for (const [label, run] of steps) {
        response = run(session, response)
        expect(response.ok, `${label}: ${response.error}`).toBe(true)
      }
      expect(waitOf(response).request.kind).toBe('farm-select')
      const saved = snapshotOf(session)
      expect(storedHistoryOf(saved).length).toBeGreaterThan(1)

      const restoreWith = (stamp: (entry: { actionStart: boolean }) => void): GameSession => {
        const snapshot = rehydrateState(JSON.parse(saved))
        for (const entry of snapshot.sessionCursor?.history ?? []) stamp(entry)
        const copy = new GameSession(snapshot)
        restored.push(copy)
        return copy
      }
      const outcomeOf = (copy: GameSession) => {
        const { ok, error, interaction, historyLength, hasActionStartSnapshot } = copy[command]()
        return { ok, error, interaction, historyLength, hasActionStartSnapshot }
      }

      const plain = restoreWith((entry) => { Reflect.deleteProperty(entry, RETIRED_KEY) })
      const plainOutcome = outcomeOf(plain)
      const plainSnapshot = snapshotOf(plain)
      expect({ ok: plainOutcome.ok, error: plainOutcome.error })
        .toEqual({ ok: expected.error === undefined, error: expected.error })
      expect(plainSnapshot.includes(RETIRED_KEY), 'the copy without the key carries it').toBe(false)
      expect(storedHistoryOf(plainSnapshot)).toHaveLength(expected.keptEntries)

      for (const [values, valueOf] of retiredKeyValues) {
        const keyed = restoreWith((entry) => { Object.assign(entry, { [RETIRED_KEY]: valueOf(entry) }) })
        expect(outcomeOf(keyed), values).toEqual(plainOutcome)
        expect(
          snapshotWithoutRetiredKey(keyed) === snapshotWithoutRetiredKey(plain),
          `${values}: the retired key changed the session`,
        ).toBe(true)
        const kept = storedHistoryOf(snapshotOf(keyed))
        expect(kept, values).toHaveLength(expected.keptEntries)
        expect(kept.map(entry => Reflect.get(entry, RETIRED_KEY)), values).toEqual(kept.map(entry => valueOf(entry)))
      }
    } finally {
      for (const copy of restored) copy.dispose()
      session.dispose()
    }
  })
})
