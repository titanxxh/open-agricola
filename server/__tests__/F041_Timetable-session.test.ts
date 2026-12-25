import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playImprovement } from './_helpers/card-play-lifecycle'
import { playMinor } from './_helpers/card-regression-session'
import { getStoredResource, setStoredResource } from '../../shared/cards/helpers/card-storage'

const id = 'F041_Timetable'

const keys = ['wood', 'clay', 'reed', 'stone'] as const

it.each(['A051_DriftNetBoat', 'D060_LargePottery', 'Major_Fireplace1'])('supplies only minor %s', target => {
  const session = mixedSession(6, (s, p) => {
    p.improvements = ['Major_Pottery']
    p.minorPlayed = [id]
    p.minorHand = [target.startsWith('Major') ? '__none__' : target]
    s.availableMajorImprovements = ['Major_Fireplace1']
    if (target === 'Major_Fireplace1') p.resources.clay = 1
    for (const key of keys) setStoredResource(p, id, key, 1)
  })
  if (target === 'Major_Fireplace1') {
    const r = session.takeAction(0, 'major-improvement')
    expect(r.ok).toBe(false)
    expect(getStoredResource(r.state.players[0]!, id, 'clay')).toBe(1)
    return
  }
  const p = playImprovement(session, target).state.players[0]!
  expect(p.minorPlayed).toContain(target)
  expect(keys.map(k => getStoredResource(p, id, k))).toEqual(target.startsWith('D') ? [1, 0, 1, 0] : [0, 1, 0, 1])
})

it.each([false, true])('stocks with major %s', major => {
  const session = mixedSession(6, (_s, p) => {
    p.minorHand = [id]
    if (major) p.improvements = ['Major_Well']
  })
  const p = playMinor(session, id).state.players[0]!
  expect(keys.map(k => getStoredResource(p, id, k))).toEqual(Array(4).fill(Number(major)))
})
