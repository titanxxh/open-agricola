import { expect, it } from 'vitest'
import { playImprovement } from './_helpers/card-play-lifecycle'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playMinor } from './_helpers/card-regression-session'

const id = 'H027_BakingTray'

it.each(['Major_ClayOven', 'E064_SimpleOven', 'M085_OvenInstallation', 'missing return', 'too cheap', 'Major_Well'])('oven cost and return %s', mode => {
  const target = mode === 'missing return' ? 'M085_OvenInstallation' : mode === 'too cheap' ? 'Major_ClayOven' : mode
  const session = mixedSession(6, (s, p) => {
    p.minorPlayed = [id]
    s.availableMajorImprovements = ['Major_ClayOven', 'Major_Well']
    p.minorHand = target.startsWith('Major') ? ['__none__'] : [target]
    p.resources.clay = mode === 'Major_ClayOven' ? 3 : mode === 'too cheap' ? 2 : 1
    if (mode === 'M085_OvenInstallation') p.improvements = ['Major_Moor_HeatingOven']
    if (mode === 'Major_Well') Object.assign(p.resources, { wood: 1, stone: 3 })
  })
  const p = (mode === 'Major_ClayOven' ? playImprovement(session, target, 'meeting-place') : playMinor(session, target)).state.players[0]!
  expect([...p.improvements, ...p.minorPlayed].includes(target)).toBe(['Major_ClayOven', 'E064_SimpleOven', 'M085_OvenInstallation'].includes(mode))
  if (mode === 'M085_OvenInstallation') expect(p.improvements).not.toContain('Major_Moor_HeatingOven')
  if (mode === 'Major_ClayOven' || mode === 'E064_SimpleOven') expect(p.resources.clay).toBe(0)
})
