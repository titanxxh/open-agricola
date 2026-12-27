import { describe, expect, it, afterEach } from 'vitest'
import { GameSession } from '../game/authoritative-session'
import { stabilizeRandomHands } from './_helpers/stabilize-random-hands'
import { markAllWorkersUsed, setActiveWorkerCount } from '../../shared/domain/player'
import { autoAdvanceRoundEnd } from './_helpers/round-end'

import '../../shared/cards/C/C108_Layabout'
import assert from 'node:assert/strict'
import * as audit47Cards from './_helpers/audit/ae-negative-47-cards'

const CARD_ID = 'C108_Layabout'

const setupHarvest = (round: number, layaboutInHand = false) => {
  const session = new GameSession(42, undefined, { deckIds: ['A', 'B', 'C', 'D', 'E'] })
  stabilizeRandomHands(session.state.players)
  const state = session.getState().state
  state.players = state.players.slice(0, 2)
  state.round = round
  state.roundPhase = 'work'
  state.currentPlayerIndex = 0
  state.players[0]!.startPlayer = true
  state.players[1]!.startPlayer = false
  state.players.forEach((player, index) => {
    if (!layaboutInHand || index !== 0) markAllWorkersUsed(state, player)
    setActiveWorkerCount(player, 1)
    player.resources.food = 5
    player.resources.grain = 0
    player.resources.wood = 0
  })
  if (layaboutInHand) state.players[0]!.occupationHand = [CARD_ID]
  return { session, state }
}

const addHarvestFarm = (state: ReturnType<typeof setupHarvest>['state'], playerIndex: number) => {
  const player = state.players[playerIndex]!
  player.fields = [{ row: 0, col: 0, stacks: [{ kind: 'grain', remaining: 2 }] }]
  player.pastures = [{
    id: `p${playerIndex + 1}-pasture`,
    size: 2,
    tiles: [{ row: 1, col: 0 }, { row: 1, col: 1 }],
    stables: 0,
    animalType: 'sheep',
    animalCount: 2,
  }]
  player.resources.sheep = 2
}

describe('C108_Layabout session', () => {
  it('C108 S1: playing Layabout through Lessons marks the next harvest to be skipped', () => {
    const { session } = setupHarvest(4, true)

    const response = session.takeAction(0, 'lessons')

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.occupationPlayed).toContain(CARD_ID)
    expect(response.state.players[0]!.cardStates[CARD_ID]?.extraData?.skipNextHarvest).toBe(true)
  })

  it('C108 S2: skips the owner\'s whole next harvest while other players harvest normally', () => {
    const { session, state } = setupHarvest(4, true)
    addHarvestFarm(state, 0)
    addHarvestFarm(state, 1)
    const played = session.takeAction(0, 'lessons')
    expect(played.ok, played.error).toBe(true)

    expect(state.players[0]!.cardStates[CARD_ID]?.extraData?.skipNextHarvest).toBe(true)

    const resp = autoAdvanceRoundEnd(session)
    const skipped = resp.state.players[0]!
    const participant = resp.state.players[1]!

    expect(skipped.fields[0]!.stacks[0]!.remaining).toBe(2)
    expect(skipped.resources).toMatchObject({ food: 5, grain: 0, wood: 0, sheep: 2, begging: 0 })
    expect(skipped.pastures[0]!.animalCount).toBe(2)
    expect(skipped.cardStates[CARD_ID]?.extraData).toMatchObject({ skipHarvestRound: 4 })
    expect(skipped.cardStates[CARD_ID]?.extraData?.skipNextHarvest).toBeUndefined()

    expect(participant.fields[0]!.stacks[0]!.remaining).toBe(1)
    expect(participant.resources).toMatchObject({ food: 3, grain: 1, sheep: 3, begging: 0 })
  })

  it('C108 S3: does not reuse a skip marker from an earlier harvest', () => {
    const { session, state } = setupHarvest(7)
    addHarvestFarm(state, 0)
    state.players[0]!.occupationPlayed.push(CARD_ID)
    state.players[0]!.cardStates[CARD_ID] = { extraData: { skipHarvestRound: 4 } }

    const resp = autoAdvanceRoundEnd(session)
    const player = resp.state.players[0]!

    expect(player.fields[0]!.stacks[0]!.remaining).toBe(1)
    expect(player.resources).toMatchObject({ food: 3, grain: 1, sheep: 3, begging: 0 })
  })
})

describe('ae-negative-47-cards', () => {
  const { sessions, save, make, finish, lesson, end, reach, sheepFarm } = audit47Cards
  afterEach(() => sessions.splice(0).forEach(s => s.dispose()))
  it('C108 N1 actual Lessons skips exactly next harvest crop feeding breeding for owner while opponent harvests normally', () => { const s = make('C108_Layabout', st => { sheepFarm(st); sheepFarm(st, 1) }, false, 4), played = finish(s, lesson(s, 'C108_Layabout'), false), r = finish(s, end(s), false); assert.equal(r.state.players[0]!.resources.food, 100); assert.equal(r.state.players[0]!.resources.grain, 0); assert.equal(r.state.players[0]!.resources.sheep, 2); assert.equal(r.state.players[0]!.fields[0]!.stacks[0]!.remaining, 2); assert.equal(r.state.players[1]!.resources.food, 96); assert.equal(r.state.players[1]!.resources.grain, 1); assert.equal(r.state.players[1]!.resources.sheep, 3); save('C108-N1', { played, r }) })
  it('C108 N2 next natural harvest is processed normally and hand-only Layabout never skips harvest', () => { const s = make('C108_Layabout', st => sheepFarm(st), false, 4); finish(s, lesson(s, 'C108_Layabout'), false); finish(s, end(s), false); const p = reach(s, 7), beforeGrain = p.state.players[0]!.resources.grain, beforeFood = p.state.players[0]!.resources.food, r = finish(s, end(s), false); assert.equal(r.state.players[0]!.resources.grain, beforeGrain + 1); assert.equal(r.state.players[0]!.resources.food, beforeFood - 4); assert.equal(r.state.players[0]!.resources.sheep, 3); const c = make('C108_Layabout', st => sheepFarm(st), false, 4), cr = finish(c, end(c), false); assert.equal(cr.state.players[0]!.resources.grain, 1); assert.equal(cr.state.players[0]!.resources.food, 96); assert.equal(cr.state.players[0]!.resources.sheep, 3); save('C108-N2', { p, r, cr }) })
})
