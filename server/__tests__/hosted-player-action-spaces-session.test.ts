import { afterEach, expect, it } from 'vitest'
import { definePlayerActionSpaceFlow, registerPlayerActionSpace } from '../../shared/cards/player-action-space'
import type { GameSession } from '../game/authoritative-session'
import { createWorkSession } from './_helpers/session-fixtures'
import { restoreSession, snapshotResponse } from './_helpers/card-play-lifecycle'
import { confirmTurns } from './_helpers/classic-fl'

const SOURCE = '__test_hosted_spaces__'
const FIRST = 'Major_Joinery'
const SECOND = 'Major_Pottery'
const ids = [`${SOURCE}:${FIRST}`, `${SOURCE}:${SECOND}`]
registerPlayerActionSpace({
  cardId: SOURCE,
  access: 'owner',
  createDefinitions: (state, ownerId) => state.players.find(player => player.id === ownerId)!.improvements.map(hostCardId => ({
    ...definePlayerActionSpaceFlow({
      id: `${SOURCE}:${hostCardId}`, nameKey: 'actions.grain-seeds.name', descriptionKey: 'actions.grain-seeds.description',
      canBeExecutedByPlayer: () => true,
      flowFactory: () => ({ type: 'leaf', actionId: 'gain', params: hostCardId === FIRST ? { wood: 1 } : { clay: 1 } }),
    }),
    hostCardId,
  })),
})
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (currentPlayerIndex = 0) => {
  const session = createWorkSession({ configure: state => {
    state.currentPlayerIndex = currentPlayerIndex
    state.round = 2
    const owner = state.players[0]!
    owner.minorPlayed = [SOURCE]
    owner.improvements = [FIRST, SECOND]
  } })
  sessions.push(session)
  return session
}

it('recovers each hosted space with its placed person and executes both definitions again next round', () => {
  const session = setup()
  confirmTurns(session, session.takeAction(0, ids[0]!))
  confirmTurns(session, session.takeAction(1, 'grain-seeds'))
  confirmTurns(session, session.takeAction(0, ids[1]!))
  const restored = restoreSession(session)
  sessions.push(restored)
  const owner = restored.state.players[0]!
  expect(restored.state.actionSpaces.filter(space => space.hostCardId).map(space => [space.id, space.hostCardId, space.takenBy])).toEqual([
    [ids[0], FIRST, [{ playerId: owner.id, workerId: '1' }]],
    [ids[1], SECOND, [{ playerId: owner.id, workerId: '2' }]],
  ])
  const newRound = confirmTurns(restored, restored.takeAction(1, 'fishing'))
  expect(newRound.state.round).toBe(3)
  expect(newRound.interaction.stateId).toBe('idle')
  const wood = owner.resources.wood
  const clay = owner.resources.clay
  const firstUse = confirmTurns(restored, restored.takeAction(0, ids[0]!))
  expect(firstUse.state.players[0]!.resources.wood).toBe(wood + 1)
  confirmTurns(restored, restored.takeAction(1, 'grain-seeds'))
  const secondUse = restored.takeAction(0, ids[1]!)
  expect(secondUse.ok, secondUse.error).toBe(true)
  expect(secondUse.state.players[0]!.resources.clay).toBe(clay + 1)
  expect(secondUse.state.events).toContainEqual(expect.objectContaining({ type: 'actionSpace.useStarted', round: 3, spaceId: ids[1] }))
  const synced = restored.buildSyncPayload(secondUse, [owner.id])
  expect(synced.state.actionSpaces.find(space => space.id === ids[1])).toMatchObject({
    hostCardId: SECOND, takenBy: [{ playerId: owner.id, workerId: '2' }],
  })
})

it('rejects the other player at each hosted space even when its own definition is doable', () => {
  const session = setup(1)
  const before = snapshotResponse(session.getState())
  for (const id of ids) {
    const denied = session.takeAction(1, id)
    expect(denied.ok).toBe(false)
    expect(snapshotResponse(denied)).toEqual(before)
    expect(denied.state.actionSpaces.find(space => space.id === id)?.takenBy).toEqual([])
  }
})

it('clears only the affected hosted spaces when the host or the source is drawn in development', () => {
  const session = setup()
  expect(session.devDrawCard(0, FIRST).ok).toBe(true)
  expect(session.state.actionSpaces.filter(space => space.hostCardId).map(space => space.id)).toEqual([ids[1]])
  expect(session.devDrawCard(0, SOURCE).ok).toBe(true)
  expect(session.state.actionSpaces.some(space => space.hostCardId)).toBe(false)
})

it('continues using a saved single space whose ID equals its registering card ID', () => {
  const legacyId = 'D051_Archway'
  const session = createWorkSession({ configure: state => {
    state.players[0]!.minorPlayed = [legacyId]
  } })
  sessions.push(session)
  const restored = restoreSession(session)
  sessions.push(restored)
  const food = restored.state.players[0]!.resources.food
  const used = restored.takeAction(0, legacyId)
  expect(used.ok, used.error).toBe(true)
  expect(used.state.players[0]!.resources.food).toBe(food + 1)
  expect(used.state.actionSpaces.find(space => space.id === legacyId)?.takenBy).toEqual([
    { playerId: used.state.players[0]!.id, workerId: '1' },
  ])
})
