import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { resolveNonSkipChoice, resolveSkipChoice } from './_helpers/trigger-select'
import { ok } from './_helpers/single-card-session'
import { confirmPlayerSwitch } from './_helpers/pending-confirms'

const id = 'G065_Lorelei'

it.each(['self', 'empty', 'opponent', 'skip'])('requires food before fishing %s', mode => {
  const session = mixedSession(6, (s, p, q) => {
    const owner = mode === 'opponent' ? q : p
    owner.minorPlayed = [id]
    owner.resources.food = Number(mode !== 'empty')
    s.actionSpaces.find(a => a.id === 'fishing')!.resources.food = 2
  })
  let r = ok(session.takeAction(0, 'fishing'))
  if (r.interaction.request.kind === 'confirm-player-switch') r = ok(confirmPlayerSwitch(session))
  if (mode !== 'empty') r = ok(mode === 'skip' ? resolveSkipChoice(session, r) : resolveNonSkipChoice(session, r))
  if (r.interaction.request.kind === 'confirm-player-switch') r = ok(confirmPlayerSwitch(session))
  const [p, q] = r.state.players
  expect(p!.resources).toMatchObject({ food: mode === 'opponent' ? 13 : mode === 'empty' ? 2 : 3, grain: Number(mode === 'self') })
  expect(q!.resources).toMatchObject({ food: mode === 'opponent' ? 0 : 10, grain: Number(mode === 'opponent') })
})
