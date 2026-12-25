import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { confirmPlayerSwitch } from './_helpers/pending-confirms'
import { resolveNonSkipChoice } from './_helpers/trigger-select'
import { goodsOf, ok } from './_helpers/single-card-session'

const id = 'F130_FishermansApprentice'

it.each(['free', 'individual cost', 'no food', 'no target'])('opponent fishes with %s', mode => {
  const occupation = mode === 'individual cost' ? 'C127_Lover' : 'F114_GardeningEnthusiast'
  const food = mode === 'no food' ? 0 : 1
  const session = mixedSession(13, (state, _, q) => {
    q.resources.food = food
    q.occupationPlayed = [id]
    q.occupationHand = [mode === 'no target' ? '__test_placeholder__' : occupation]
    state.actionSpaces.find(s => s.id === 'fishing')!.resources.food = 2
  })
  let r = session.takeAction(0, 'fishing')
  for (let i = 0; i < 10 && r.interaction.stateId === 'wait' && r.interaction.request.kind !== 'confirm-next-player'; i++) {
    if (r.interaction.request.kind === 'confirm-player-switch') r = confirmPlayerSwitch(session)
    else {
      expect(r.interaction.playerIndex).toBe(1)
      r = resolveNonSkipChoice(session, r)
    }
  }
  const played = mode === 'free' || mode === 'individual cost'
  ok(r)
  expect(r.state.players[1]!.occupationPlayed.includes(occupation)).toBe(played)
  expect(goodsOf(r, 1)).toMatchObject({ food: food - Number(played), begging: Number(mode === 'individual cost') })
  expect(goodsOf(r).food).toBe(12 + Number(played))
})
