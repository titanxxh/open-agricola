import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playOccupation } from './_helpers/card-play-lifecycle'
import { playMinor } from './_helpers/card-regression-session'
import { resolveNonSkipChoice, resolveSkipChoice } from './_helpers/trigger-select'
import { goodsOf, ok } from './_helpers/single-card-session'

const id = 'G068_Bounty'

it.each(['occupation', 'passing', 'fixed', 'dual', 'skip'])('bonus icon on %s', mode => {
  const card = mode === 'passing' ? 'H004_BuildingMaterial' : mode === 'fixed' ? 'F080_MountainCave'
    : mode === 'dual' ? 'D060_LargePottery' : 'A098_StableArchitect'
  const session = mixedSession(5, (state, p) => {
    p.minorPlayed = [id]
    p.improvements = ['Major_Pottery']
    state.availableMajorImprovements = state.availableMajorImprovements.filter(c => c !== 'Major_Pottery')
    Object.assign(p.resources, { wood: 1, clay: 1, stone: 1 })
    if (card.startsWith('A')) p.occupationHand = [card]
    else p.minorHand = [card]
  })
  let r = card.startsWith('A') ? playOccupation(session, card) : playMinor(session, card)
  if (mode === 'passing') {
    expect(r.state.players[1]!.minorHand).toContain(card)
    r = resolveNonSkipChoice(session, r)
  } else expect([...r.state.players[0]!.occupationPlayed, ...r.state.players[0]!.minorPlayed]).toContain(card)
  const buy = mode === 'dual' || mode === 'occupation'
  if (buy) r = resolveNonSkipChoice(session, r)
  if (mode === 'skip') r = resolveSkipChoice(session, r)
  ok(r)
  expect(r.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  expect(goodsOf(r)).toMatchObject({ vegetable: Number(buy), food: 10 - Number(buy) - Number(mode === 'fixed') })
})
