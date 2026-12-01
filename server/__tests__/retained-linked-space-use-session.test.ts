import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { expect, it } from 'vitest'
import { isSyntheticLinkedOccupancy } from '../../shared/domain/space'
import { rehydrateState, type PersistedSessionSnapshot } from '../../shared/session/serialization'
import { GameSession } from '../game/authoritative-session'
import { getChoiceOptions } from './_helpers/session-assertions'

it('continues a pre-upgrade Job Contract offer through its original occupation and occupancy leaves', () => {
  // The predecessor offered Lessons even with Farm School Graduate in play.
  const file = readFileSync(new URL('./fixtures/legacy-job-contract.json.gz', import.meta.url))
  const { producer, pending }: { producer: string, pending: PersistedSessionSnapshot } = JSON.parse(gunzipSync(file).toString())
  expect(producer).toBe('b704017dc7f7d5e91a277fb72b485a231eeb913f')
  expect(JSON.stringify(pending.sessionCursor.engineStackCursor)).toContain('card_C023_JobContract_occupyLessons')
  const session = new GameSession(rehydrateState(pending))
  try {
    const offer = session.getState()
    expect(offer.state.players[0]!.occupationPlayed).toEqual(['CWM020_FarmSchoolGraduate'])
    const options = getChoiceOptions(offer)
    expect(options.map(option => option.value)).toContain('__skip__')
    const accept = options.find(option => option.value !== '__skip__')!
    const lessons = session.resolveChoice(0, accept.value)
    expect(lessons.ok, lessons.error).toBe(true)
    expect(getChoiceOptions(lessons).map(option => option.value)).toEqual(['A113_HeresyTeacher', 'B109_PaperMaker'])
    expect(lessons.state.players[0]!.resources.food).toBe(6)

    const result = session.resolveChoice(0, 'A113_HeresyTeacher')
    expect(result.ok, result.error).toBe(true)
    expect(result.state.players[0]!.occupationPlayed).toEqual(['CWM020_FarmSchoolGraduate', 'A113_HeresyTeacher'])
    expect(result.state.players[0]!.resources.food).toBe(5)
    const primary = result.state.actionSpaces.find(space => space.id === 'day-laborer')!
    const linked = result.state.actionSpaces.find(space => space.id === 'lessons')!
    expect(primary.takenBy).toEqual([{ playerId: 'p1', workerId: '1' }])
    expect(linked.takenBy).toHaveLength(1)
    expect(isSyntheticLinkedOccupancy(linked.takenBy[0], {
      sourceCard: 'C023_JobContract', linkedWorkerId: primary.takenBy[0]!.workerId,
    })).toBe(true)
    expect(result.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'confirm-next-player' } })
  } finally {
    session.dispose()
  }
})
