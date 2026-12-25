import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playMinor } from './_helpers/card-regression-session'
import { resolveNonSkipChoice, resolveSkipChoice } from './_helpers/trigger-select'
import { confirmPlayerSwitch } from './_helpers/pending-confirms'
import { goodsOf, ok } from './_helpers/single-card-session'

const id = 'G062_BronzeOven'

it.each(['immediate', 'later', 'skip', 'no grain'])('invites other bakers just once %s', mode => {
  const session = mixedSession(6, (s, p) => {
    if (mode === 'immediate' || mode === 'skip') p.minorHand = [id]
    else p.minorPlayed = [id]
    Object.assign(p.resources, { grain: 2, clay: 2, stone: 2 })
    for (const q of s.players.slice(1)) {
      q.minorPlayed = ['E064_SimpleOven']
      q.resources.grain = mode === 'no grain' ? 0 : 1
    }
  }, 3)
  const buying = mode === 'immediate' || mode === 'skip'
  let r = ok(buying ? playMinor(session, id) : session.takeAction(0, 'grain-utilization'))
  if (buying) r = ok((mode === 'skip' ? resolveSkipChoice : resolveNonSkipChoice)(session, r))
  for (let i = 0; i < 12 && r.interaction.stateId === 'wait'; i++) {
    if (r.interaction.request.kind === 'confirm-next-player') break
    if (r.interaction.request.kind === 'confirm-player-switch') r = ok(confirmPlayerSwitch(session))
    else {
      if (r.interaction.playerIndex === 0) expect(r.interaction.promptKey).toBe('ui.interactionBakeBreadChoice')
      r = ok(resolveNonSkipChoice(session, r))
    }
  }
  expect(goodsOf(r)).toMatchObject({ food: mode === 'skip' ? 10 : 16, grain: mode === 'skip' ? 2 : 1 })
  for (const seat of [1, 2]) expect(goodsOf(r, seat).food).toBe(mode === 'skip' || mode === 'no grain' ? 10 : 13)
  expect(r.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
})
