import { afterEach, expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { resolveNonSkipChoice } from './_helpers/trigger-select'
import { confirmPlayerSwitch } from './_helpers/pending-confirms'
import { cardSession, disposeCardSessions, goodsOf, ok } from './_helpers/single-card-session'

afterEach(disposeCardSessions)

const id = 'H111_MasterBaker'

it.each(['self', 'other', 'no grain'])('two ovens by %s', mode => {
  const session = mixedSession(6, (_s, p, q) => {
    const owner = mode === 'self' ? p : q
    owner.occupationPlayed = [id]
    owner.minorPlayed = ['E057_CheeseFondue']
    owner.resources.sheep = 1
    owner.houseAnimals = { '2-0': 'sheep' }
    p.resources.grain = mode === 'self' ? 1 : 2
    p.improvements = ['Major_Fireplace1', 'Major_ClayOven']
    q.resources.grain = mode === 'no grain' ? 0 : 1
    q.minorPlayed.push('E064_SimpleOven')
  })
  let r = session.takeAction(0, 'grain-utilization')
  expect(goodsOf(r).grain).toBe(2)
  r = session.resolveChoice(0, 'bulk:Major_Fireplace1=1,Major_ClayOven=1')
  let invitations = 0
  for (let n = 0; n < 6 && r.interaction.stateId === 'wait'; n++) {
    if (r.interaction.request.kind === 'confirm-next-player') break
    if (r.interaction.request.kind === 'confirm-player-switch') r = confirmPlayerSwitch(session)
    else {
      expect(r.interaction.playerIndex).toBe(1)
      if (r.interaction.sourceCard === id && r.interaction.promptKey !== 'ui.interactionBakeBreadChoice') invitations++
      r = resolveNonSkipChoice(session, r)
    }
  }
  ok(r)
  expect(goodsOf(r).food).toBe(mode === 'self' ? 18 : 17)
  expect(goodsOf(r, 1).food).toBe(mode === 'other' ? 14 : 10)
  expect(invitations).toBe(Number(mode === 'other'))
})

it.each([false, true])('checks whether the granted grain can be used with oven %s', oven => {
  const session = cardSession({ round: 6, reveal: ['grain-utilization'] }, p => {
    p.resources.food = 10
    p.occupationPlayed = [id]
    if (oven) p.improvements = ['Major_ClayOven']
  })
  const result = session.takeAction(0, 'grain-utilization')
  expect(result.ok).toBe(oven)
  expect(goodsOf(result)).toMatchObject({ grain: 0, food: oven ? 15 : 10 })
})

it('can use Potter Ceramics when baking after the opponent', () => {
  const session = mixedSession(6, (_, p, q) => {
    p.resources.grain = 1
    p.improvements = ['Major_ClayOven']
    q.occupationPlayed = [id]
    q.minorPlayed = ['D066_PotterCeramics']
    q.resources.clay = 1
    q.improvements = ['Major_ClayOven2']
  })
  let r = ok(session.takeAction(0, 'grain-utilization'))
  for (let n = 0; n < 8 && r.interaction.request.kind !== 'confirm-next-player'; n++) {
    r = ok(r.interaction.request.kind === 'confirm-player-switch'
      ? confirmPlayerSwitch(session) : resolveNonSkipChoice(session, r))
  }
  expect(goodsOf(r)).toMatchObject({ grain: 0, food: 15 })
  expect(goodsOf(r, 1)).toMatchObject({ grain: 0, clay: 0, food: 15 })
})
