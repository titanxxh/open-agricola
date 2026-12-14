import assert from 'node:assert/strict'
import { expect, it, onTestFinished } from 'vitest'
import { rehydrateState, serializeSessionSnapshot } from '../../shared/session/serialization'
import { GameSession } from '../game/authoritative-session'
import { createWorkSession, forkSession } from './_helpers/session-fixtures'
import { getChoiceOptions } from './_helpers/session-assertions'

function restoreOldTake(session: GameSession, outerTarget?: string) {
  const snapshot = serializeSessionSnapshot(session.state, session)
  let count = 0
  const json = JSON.stringify(snapshot, (key, value) => {
    if (key !== 'actionContext' || !value?.resource || !value.targetSpaceId) return value
    const { targetSpaceId, ...rest } = value
    count++
    return { ...rest, spaceId: targetSpaceId, targetSpaceId: outerTarget }
  })
  expect(count).toBeGreaterThan(0)
  const restored = new GameSession(rehydrateState(JSON.parse(json)))
  onTestFinished(() => restored.dispose())
  return restored
}

it.each([undefined, 'reed-bank', 'sheep-market'])('resumes an old optional take with prior target %s and continues the market use', outerTarget => {
  const original = createWorkSession({
    options: { playerCount: 3 },
    configure(state) {
      state.round = 14
      state.players[0]!.occupationPlayed = ['A137_RiverineShepherd', 'D138_PetLover']
      state.players[0]!.resources.food = 0
      Object.assign(state.actionSpaces.find(space => space.id === 'reed-bank')!.resources, { reed: 2, food: 3 })
      state.actionSpaces.find(space => space.id === 'sheep-market')!.resources.sheep = 1
    },
  })
  onTestFinished(() => original.dispose())
  const offered = original.takeAction(0, 'sheep-market')
  const choices = getChoiceOptions(offered)
  const take = choices.find(option => option.labelParams?.spaceId === 'reed-bank')
  assert(take)
  const restored = restoreOldTake(original, outerTarget)
  expect(getChoiceOptions(restored.getState())).toEqual(choices)
  const frame = restored.createSessionPrivateCursor().engineStackCursor.frames[0]!
  const pending = frame.engineSnapshot.pendingData[0]!.pending
  expect(pending.contextSnapshot).toMatchObject({ actionContext: { targetSpaceId: 'reed-bank', amount: 1 } })
  expect(pending.contextSnapshot).not.toHaveProperty('actionContext.spaceId')

  const accepted = restored.resolveChoice(0, take.value)
  expect(accepted.ok, accepted.error).toBe(true)
  expect(accepted.state.players[0]!.resources).toMatchObject({ reed: 1, sheep: 0, food: 0 })
  expect(accepted.state.actionSpaces.find(space => space.id === 'reed-bank')!.resources).toMatchObject({ reed: 1, food: 3 })
  const replace = getChoiceOptions(accepted).find(option => option.sourceCard === 'D138_PetLover')
  assert(replace)
  const reconnected = forkSession(restored)
  onTestFinished(() => reconnected.dispose())
  expect(getChoiceOptions(reconnected.getState())).toEqual(getChoiceOptions(accepted))
  const result = reconnected.resolveChoice(0, replace.value)
  expect(result.ok, result.error).toBe(true)
  expect(result.state.players[0]!.resources).toMatchObject({ reed: 1, sheep: 1, food: 3, grain: 1 })
  expect(result.state.events.filter(event => event.type === 'resource.moved' && event.reason === 'collect')).toMatchObject([
    { from: { kind: 'actionSpace', spaceId: 'reed-bank' }, resources: { reed: 1 } },
  ])
})

it('undo restores the original choices and permits another source after reconnect', () => {
  const original = createWorkSession({ configure(state) {
    state.players[0]!.minorPlayed = ['A082_WorkCertificate']
    state.actionSpaces.find(space => space.id === 'forest')!.resources.wood = 5
    state.actionSpaces.find(space => space.id === 'clay-pit')!.resources.clay = 4
  } })
  onTestFinished(() => original.dispose())
  const options = getChoiceOptions(original.takeAction(0, 'grain-seeds'))
  const wood = options.find(option => option.labelParams?.spaceId === 'forest')
  const clay = options.find(option => option.labelParams?.spaceId === 'clay-pit')
  assert(wood && clay)
  const accepted = original.resolveChoice(0, wood.value)
  expect(accepted.state.players[0]!.resources).toMatchObject({ wood: 1, grain: 1 })
  const restored = restoreOldTake(original)
  const undone = restored.undoStep()
  expect(undone.ok, undone.error).toBe(true)
  expect(getChoiceOptions(undone)).toEqual(options)
  const reconnected = forkSession(restored)
  onTestFinished(() => reconnected.dispose())
  const changed = reconnected.resolveChoice(0, clay.value)
  expect(changed.ok, changed.error).toBe(true)
  expect(changed.state.players[0]!.resources).toMatchObject({ wood: 0, clay: 1, grain: 1 })
  expect(changed.state.actionSpaces.find(space => space.id === 'forest')!.resources.wood).toBe(5)
  expect(changed.state.actionSpaces.find(space => space.id === 'clay-pit')!.resources.clay).toBe(3)
})
