import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playImprovement } from './_helpers/card-play-lifecycle'
import { isCardFlagged } from '../../shared/cards/helpers/card-state'
import { resolveSkipChoice } from './_helpers/trigger-select'
import { ok } from './_helpers/single-card-session'

const id = 'G082_Foresight'

it.each(['G071_DualField', 'Major_Fireplace1', 'G043_FoodStorehouse', 'cancel'])('next purchase %s', target => {
  const session = mixedSession(6, (state, p) => {
    p.minorPlayed = [id]
    p.occupationPlayed = ['A098_StableArchitect', 'A100_Curator']
    p.minorHand = target === 'cancel' ? ['G071_DualField'] : ['G071_DualField', 'G043_FoodStorehouse']
    p.resources.wood = 1
    state.availableMajorImprovements = ['Major_Fireplace1']
  })
  const r = target === 'cancel' ? resolveSkipChoice(session, session.takeAction(0, 'meeting-place'))
    : playImprovement(session, target)
  ok(r)
  const p = r.state.players[0]!
  expect(isCardFlagged(p, id)).toBe(target !== 'cancel')
  if (target !== 'cancel') expect([...p.minorPlayed, ...p.improvements]).toContain(target)
  expect(p.resources.wood).toBe(target === 'G043_FoodStorehouse' ? 0 : 1)
})

it('consumes the discount before Festival Planning can offer another improvement', () => {
  const first = 'C072_FestivalPlanning'
  const second = 'A051_DriftNetBoat'
  const session = mixedSession(6, (s, p) => {
    p.minorPlayed = [id]
    p.occupationPlayed = ['A098_StableArchitect', 'A100_Curator']
    p.minorHand = [first, second]
    p.resources.food = 1
    s.availableMajorImprovements = []
  })
  const result = playImprovement(session, first, 'meeting-place')
  const player = result.state.players[0]!
  expect(player.minorPlayed).toContain(first)
  expect(player.resources.food).toBe(0)
  expect(player.minorHand).toContain(second)
  expect(isCardFlagged(player, id)).toBe(true)
  expect(result.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
})

it('does not consume its own benefit on purchase', () => {
  const session = mixedSession(6, (_, p) => {
    p.occupationPlayed = ['A098_StableArchitect', 'A100_Curator']
    p.minorHand = [id]
  })
  const result = playImprovement(session, id, 'meeting-place')
  expect(result.state.players[0]!.minorPlayed).toContain(id)
  expect(isCardFlagged(result.state.players[0]!, id)).toBe(false)
})
