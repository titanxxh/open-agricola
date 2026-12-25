import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { loadTestCardImpls } from './_helpers/session-fixtures'
import { resolveNonSkipChoice } from './_helpers/trigger-select'
import { isLessonsSpaceId } from '../../shared/cards/helpers/lessons-spaces'

const id = 'H028_DaycareCenter'

it.each(['ordinary', 'variable', 'zero', 'extra', 'blocked', 'no wood', 'needs wood'])('lessons %s', mode => {
  const target = mode === 'extra' ? 'C127_Lover' : 'A116_WoodCutter'
  const space = mode === 'variable' || mode === 'zero' ? 'lessons-56-variable' : 'lessons'
  const session = mixedSession(12, (s, p, q) => {
    p.minorPlayed = [id]
    p.occupationPlayed = ['A098_StableArchitect', 'A100_Curator']
    p.occupationHand = [target]
    p.rooms = 3
    p.roomTiles.push({ row: 0, col: 0 })
    p.resources.wood = Number(mode !== 'no wood')
    p.resources.food = mode === 'zero' ? 0 : 4
    for (const a of s.actionSpaces) if (isLessonsSpaceId(a.id) && (a.id !== space || mode === 'blocked')) a.takenBy = [{ playerId: q.id, workerId: '1' }]
  }, space === 'lessons' ? 2 : 5)
  if (mode === 'needs wood') loadTestCardImpls(session, { [target]: { prerequisiteCheck: p => p.resources.wood > 0 } })
  let r = session.takeAction(0, 'wish-children')
  const active = mode !== 'blocked' && mode !== 'no wood' && mode !== 'needs wood'
  if (active) {
    r = resolveNonSkipChoice(session, r)
    for (let i = 0; i < 3 && r.interaction.request.kind === 'choice'; i++) r = resolveNonSkipChoice(session, r)
  }
  expect(r.ok, r.error).toBe(true)
  expect(r.state.players[0]!.occupationPlayed.includes(target)).toBe(active)
  expect(r.state.players[0]!.resources.food).toBe(mode === 'zero' ? 0 : mode === 'extra' ? 2 : 4)
  if (mode === 'needs wood') expect(r.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  const lesson = r.state.actionSpaces.find(a => a.id === space)!
  expect(lesson.resources.wood).toBe(Number(active))
  expect(lesson.takenBy.some(ref => ref.playerId === 'p1')).toBe(active)
})

it.each(['urgent-wish-children', 'modest-wish-children-56'])('does not trigger after %s', space => {
  const session = mixedSession(14, (_s, p) => {
    p.minorPlayed = [id]
    p.occupationHand = ['A116_WoodCutter']
    p.resources.wood = 1
    p.rooms = 3
    p.roomTiles.push({ row: 0, col: 0 })
  }, space === 'urgent-wish-children' ? 2 : 5)
  const r = session.takeAction(0, space)
  expect(r.ok, r.error).toBe(true)
  expect(r.state.players[0]!.resources.wood).toBe(1)
  expect(r.state.players[0]!.occupationPlayed).toHaveLength(0)
  expect(r.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
})
