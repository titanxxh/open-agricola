import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { isCardFlagged, setCardFlag } from '../../shared/cards/helpers/card-state'
import { playOccupation } from './_helpers/card-play-lifecycle'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { resolveNonSkipChoice } from './_helpers/trigger-select'

const id = 'G131_Speculator'

it.each([4, 5])('buys in round %i', round => {
  const session = mixedSession(round, (_s, p) => { p.occupationHand = [id] }, 3)
  const p = playOccupation(session, id).state.players[0]!
  expect(isCardFlagged(p, id)).toBe(round === 4)
})

it.each(['upgrade', 'no fireplace', 'late', 'empty', 'wrong round'])('at round start %s', mode => {
  const session = mixedSession(mode === 'wrong round' ? 7 : 8, (s, p) => {
    p.occupationPlayed = [id]
    if (mode === 'upgrade') p.improvements = ['Major_Fireplace1']
    s.availableMajorImprovements = mode === 'empty' ? [] : ['Major_CookingHearth1']
    setCardFlag(p, id, mode !== 'late')
    for (const q of s.players) markAllWorkersUsed(s, q)
  }, 3)
  const r = autoAdvanceRoundEnd(session, { onChoice: () => resolveNonSkipChoice(session, session.getState()) })
  const p = r.state.players[0]!
  expect(p.improvements.includes('Major_CookingHearth1')).toBe(['upgrade', 'no fireplace'].includes(mode))
  expect(p.resources.clay).toBe(0)
})
