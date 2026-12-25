import { loadTestCardImpls } from './_helpers/session-fixtures'
import { playOccupation, playImprovement } from './_helpers/card-play-lifecycle'
import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playMinor } from './_helpers/card-regression-session'

const id = 'H131_Manufacturer'

it.each(['wood', 'stone', 'clay', 'dual', 'short'])('workshop discount in %s', mode => {
  const session = mixedSession(6, (s, p) => {
    p.occupationPlayed = [id]
    p.houseType = mode === 'wood' ? 'wood' : mode === 'stone' ? 'stone' : 'clay'
    s.availableMajorImprovements = ['Major_Joinery']
    p.minorHand = ['D060_LargePottery']
    if (mode === 'dual') p.improvements = ['Major_Pottery']
    else if (mode === 'clay') p.resources.wood = 2
    else Object.assign(p.resources, { wood: 1, stone: Number(mode !== 'short') })
  })
  const target = mode === 'dual' ? 'D060_LargePottery' : 'Major_Joinery'
  const p = (mode === 'clay' || mode === 'stone' ? playImprovement(session, target, 'meeting-place') : playMinor(session, target)).state.players[0]!
  const built = mode !== 'short' && mode !== 'wood'
  expect([...p.improvements, ...p.minorPlayed].includes(target)).toBe(built)
  if (built) expect(p.resources).toMatchObject({ wood: 0, stone: 0 })
  if (mode === 'dual') expect(p.improvements).not.toContain('Major_Pottery')
})

it('does not expand a restricted minor grant', () => {
  const session = mixedSession(6, (s, p) => {
    p.houseType = 'stone'
    p.occupationPlayed = [id]
    p.occupationHand = ['A116_WoodCutter']
    p.minorHand = ['A051_DriftNetBoat', 'E064_SimpleOven']
    s.availableMajorImprovements = ['Major_Joinery']
    Object.assign(p.resources, { wood: 2, clay: 2, reed: 1 })
  })
  loadTestCardImpls(session, { 'A116_WoodCutter': { effect: {
    id: 'A116_WoodCutter',
    onBuy: () => ({
      type: 'leaf', actionId: 'improvement', sourceCard: 'A116_WoodCutter',
      params: { types: ['minor'], allowedPurchases: ['A051_DriftNetBoat', 'E064_SimpleOven'] },
    }),
  } } })
  const r = playOccupation(session, 'A116_WoodCutter')
  if (r.interaction.stateId !== 'wait') throw Error('no menu')
  expect(r.interaction.request.options?.map(o => o.value).sort()).toEqual(['A051_DriftNetBoat', 'E064_SimpleOven'])
})
