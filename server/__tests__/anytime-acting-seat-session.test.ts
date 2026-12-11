import { afterEach, describe, expect, it } from 'vitest'
import type { GameState } from '../../shared/contract/types'
import type { SessionResponse } from '../../shared/session/session-core'
import { rehydrateState, serializeSessionSnapshot } from '../../shared/session/serialization'
import { GameSession } from '../game/authoritative-session'
import { createWorkSession } from './_helpers/session-fixtures'
import { assertRejectedUnchanged } from './_helpers/negative-rule-audit'
import { confirmPlayerSwitch } from './_helpers/pending-confirms'

import '../../shared/cards/A/A132_Publican'
import '../../shared/cards/D/D114_SeedTrader'

const sessions: GameSession[] = []
afterEach(() => { for (const session of sessions.splice(0)) session.dispose() })

const keepSheepInHouse = (player: GameState['players'][number]) => {
  const room = player.roomTiles[0]!
  player.resources.sheep = 1
  player.houseAnimals = { [`${room.row}-${room.col}`]: 'sheep' }
}

const publicanScenario = (options: { sowerVegetable?: number } = {}) => {
  const session = createWorkSession({ configure(state) {
    state.currentPlayerIndex = 1
    state.round = 1
    state.roundActionOrder = state.roundActionOrder.map(() => null)
    state.roundActionOrder[0] = 'grain-utilization'
    for (const player of state.players) {
      player.occupationHand = ['__test_placeholder__']
      player.minorHand = ['__test_placeholder__']
    }
    const publican = state.players[0]!
    publican.occupationPlayed.push('A132_Publican')
    publican.resources.grain = 3
    publican.improvements.push('Major_Fireplace2')
    keepSheepInHouse(publican)
    const sower = state.players[1]!
    sower.resources.grain = 0
    sower.resources.vegetable = options.sowerVegetable ?? 0
    sower.resources.food = 2
    sower.fields = [{ row: 0, col: 0, stacks: [] }, { row: 0, col: 1, stacks: [] }]
    sower.improvements.push('Major_Fireplace1')
    keepSheepInHouse(sower)
    sower.occupationPlayed.push('D114_SeedTrader')
    sower.cardStates.D114_SeedTrader = { counters: { grain: 1, vegetable: 0 }, extraData: {} }
    state.availableMajorImprovements = state.availableMajorImprovements
      .filter((id) => id !== 'Major_Fireplace1' && id !== 'Major_Fireplace2')
  } })
  sessions.push(session)
  return session
}

const advancePastPlayerSwitches = (session: GameSession, resp: SessionResponse) => {
  while (resp.interaction.stateId === 'wait' && resp.interaction.request.kind === 'confirm-player-switch') {
    resp = confirmPlayerSwitch(session)
  }
  return resp
}

const toPublicanPrompt = (session: GameSession) => {
  const resp = advancePastPlayerSwitches(session, session.takeAction(1, 'grain-utilization'))
  expect(resp.interaction).toMatchObject({ stateId: 'wait', playerIndex: 0, sourceCard: 'A132_Publican' })
  return resp
}

const anytimeIds = (resp: SessionResponse) => resp.interaction.anytimeActions.map((action) => action.id)

describe('anytime actions belong to the seat the prompt waits for', () => {
  it('gives the Publican prompt recipient its own anytime actions while the Sow scope is unguarded', () => {
    const session = publicanScenario()
    const resp = toPublicanPrompt(session)
    expect(session.createSessionPrivateCursor().provisionalContinuationScopes).toMatchObject([{ guarded: false }])
    expect(anytimeIds(resp)).toContain('exchange')
    expect(anytimeIds(resp)).not.toContain('D114-seed-trader-anytime')
    expect(resp.interaction.allowedCommands).toContain('takeAnytimeAction')

    const rejected = assertRejectedUnchanged(session, () => session.takeAnytimeAction(1, 'D114-seed-trader-anytime'))
    expect(rejected.error).toBe('not your turn')
    expect(assertRejectedUnchanged(session, () => session.takeAnytimeAction(1, 'exchange')).error).toBe('not your turn')

    const cooked = session.takeAnytimeAction(0, 'exchange')
    expect([cooked.ok, cooked.error]).toEqual([true, undefined])
    expect(cooked.interaction).toMatchObject({ stateId: 'wait', playerIndex: 0 })
    if (cooked.interaction.stateId !== 'wait') throw new Error('expected the cooking choice')
    expect(cooked.interaction.request.kind).not.toBe('confirm-player-switch')
  })

  it('returns seat 0 to the Publican prompt after its own cooking, and the scope abort restores it on decline', () => {
    const session = publicanScenario()
    toPublicanPrompt(session)
    const food = session.state.players[0]!.resources.food
    let resp = session.takeAnytimeAction(0, 'exchange')
    if (resp.interaction.stateId !== 'wait') throw new Error('expected the cooking choice')
    resp = advancePastPlayerSwitches(session, session.resolveChoice(0, 'bulk:0=1'))
    expect(resp.state.players[0]!.resources).toMatchObject({ sheep: 0, food: food + 2 })
    expect(resp.interaction).toMatchObject({ stateId: 'wait', playerIndex: 0, sourceCard: 'A132_Publican' })
    expect(session.createSessionPrivateCursor().provisionalContinuationScopes).toMatchObject([{ guarded: false }])

    resp = advancePastPlayerSwitches(session, session.resolveChoice(0, '__skip__'))
    expect(resp.interaction.stateId).toBe('idle')
    expect(resp.state.players[0]!.resources).toMatchObject({ sheep: 1, food, grain: 3 })
    expect(resp.state.players[1]!.resources).toMatchObject({ sheep: 1, food: 2, grain: 0 })
    expect(resp.state.log.filter((entry) => entry.key === 'log.provisionalContinuationRollback')).toHaveLength(1)
    expect(resp.actionAvailability?.['grain-utilization']).toBe(false)
  })

  it('derives the anytime seat for a game restored at the Publican prompt', () => {
    const session = publicanScenario()
    toPublicanPrompt(session)
    const snapshot = serializeSessionSnapshot(session.state, session)
    const restored = new GameSession(rehydrateState(JSON.parse(JSON.stringify(snapshot))))
    sessions.push(restored)
    let resp = restored.getState()
    expect(resp.interaction).toMatchObject({ stateId: 'wait', playerIndex: 0, sourceCard: 'A132_Publican' })
    expect(anytimeIds(resp)).toContain('exchange')
    expect(anytimeIds(resp)).not.toContain('D114-seed-trader-anytime')
    if (resp.interaction.stateId !== 'wait') throw new Error('expected Publican choice')
    const accept = resp.interaction.request.options.find((option) => option.value !== '__skip__')
    resp = advancePastPlayerSwitches(restored, restored.resolveChoice(0, accept!.value))
    expect(resp.interaction).toMatchObject({ stateId: 'wait', playerIndex: 1, promptKey: 'ui.interactionSowSelect' })
  })

  it('offers no anytime actions at the Publican prompt once the Sow scope is guarded', () => {
    const session = publicanScenario({ sowerVegetable: 1 })
    const resp = toPublicanPrompt(session)
    expect(session.createSessionPrivateCursor().provisionalContinuationScopes).toMatchObject([{ guarded: true }])
    expect(resp.interaction.anytimeActions).toEqual([])
    expect(resp.interaction.allowedCommands).not.toContain('takeAnytimeAction')
    assertRejectedUnchanged(session, () => session.takeAnytimeAction(0, 'exchange'))
    assertRejectedUnchanged(session, () => session.takeAnytimeAction(1, 'exchange'))
  })

  it('keeps the current player as the anytime seat with no prompt or scope open', () => {
    const session = publicanScenario()
    const resp = session.getState()
    expect(resp.interaction.stateId).toBe('idle')
    expect(anytimeIds(resp)).toEqual(expect.arrayContaining(['exchange', 'D114-seed-trader-anytime']))
    expect(assertRejectedUnchanged(session, () => session.takeAnytimeAction(0, 'exchange')).error).toBe('not your turn')
    const bought = session.takeAnytimeAction(1, 'D114-seed-trader-anytime')
    expect([bought.ok, bought.error]).toEqual([true, undefined])
    expect(bought.state.players[1]!.resources).toMatchObject({ food: 0, grain: 1 })
  })
})
