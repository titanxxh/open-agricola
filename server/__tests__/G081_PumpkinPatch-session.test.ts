import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playImprovement } from './_helpers/card-play-lifecycle'
import { playMinor } from './_helpers/card-regression-session'

const id = 'G081_PumpkinPatch'

it.each(['well', 'dual', 'upgrade', 'minor'])('discount for %s', mode => {
  const target = mode === 'well' ? 'Major_Well' : mode === 'dual' ? 'D060_LargePottery'
    : mode === 'upgrade' ? 'Major_CookingHearth1' : 'H070_PotatoDibber'
  const session = mixedSession(6, (state, p) => {
    p.minorPlayed = [id]
    state.availableMajorImprovements = [mode === 'well' ? 'Major_Well' : 'Major_CookingHearth1']
    p.minorHand = [target.startsWith('Major') ? '__test_placeholder__' : target]
    p.resources.stone = mode === 'well' ? 3 : mode === 'dual' ? 1 : 0
    if (mode === 'dual') p.improvements = ['Major_Pottery']
    if (mode === 'upgrade') p.improvements = ['Major_Fireplace1']
  })
  const r = mode === 'minor' ? playMinor(session, target) : playImprovement(session, target)
  const p = r.state.players[0]!
  expect([...p.minorPlayed, ...p.improvements].includes(target)).toBe(mode !== 'minor')
  expect(p.resources.stone).toBe(0)
  if (mode === 'upgrade') expect(p.improvements).not.toContain('Major_Fireplace1')
  if (mode === 'dual') expect(p.improvements).not.toContain('Major_Pottery')
})
