import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { flOptions } from './_helpers/classic-fl'
import { resolveNonSkipChoice } from './_helpers/trigger-select'

const id = 'F101_AwardWinner'

it.each(['all supplied', 'major', 'short', 'used'])('buy after %s', mode => {
  const session = mixedSession(6, (s, p) => {
    p.occupationPlayed = [id]
    s.availableMajorImprovements = ['Major_Fireplace1']
    if (mode === 'all supplied') {
      p.minorPlayed = ['F041_Timetable']
      p.cardStates.F041_Timetable = { counters: { reed: 1, wood: 1 } }
      p.minorHand = ['A051_DriftNetBoat']
      p.resources.wood = 1
    } else {
      p.resources.clay = mode === 'short' ? 2 : 3
      if (mode === 'used') p.cardStates[id] = { extraData: { round: 6 } }
    }
  })
  let r = session.takeAction(0, "major-improvement")
  if (mode === 'all supplied' && r.interaction.stateId === 'wait' && r.interaction.sourceCard !== id) {
    const options = flOptions(r)
    const pick = options.find(o => o.effectPreview?.kind === "payment" && !o.effectPreview.resourcesPaid?.wood)
    r = session.resolveChoice(0, pick!.value)
  }
  const accept = mode === 'all supplied' || mode === 'major'
  if (accept) r = resolveNonSkipChoice(session, r)
  expect(r.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  const p = r.state.players[0]!
  if (mode === 'all supplied') expect(p.cardStates.F041_Timetable?.counters).toMatchObject({ wood: 0, reed: 0 })
  expect(p.cardStates[id]?.counters?.bonusVp ?? 0).toBe(Number(accept))
  expect(p.resources.wood + p.resources.clay).toBe(Number(mode === 'used'))
})
