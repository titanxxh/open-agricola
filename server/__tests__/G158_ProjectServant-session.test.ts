import { afterEach, expect, it } from 'vitest'
import type { GameState } from '../../shared/contract/types'
import { cardSession, disposeCardSessions, endRound } from './_helpers/single-card-session'

afterEach(disposeCardSessions)

function special(st: GameState, seat: number, present: boolean) {
  const p = st.players[seat]!
  p.fields = [0, 1, 2, 3].map(n => ({ row: Math.floor(n / 2), col: 1 + (n % 2), stacks: [] }))
  p.occupationPlayed = ['B085_FarmHand']
  if (present) p.cardStates = { B085_FarmHand: { extraData: { position: { row: 0, col: 1 } } } }
}

it.each([true, false])('G158 end of work special stable %s', present => {
  const s = cardSession({ round: 7 }, (player, state) => {
    for (const participant of state.players) participant.resources.food = 12
    special(state, 0, present)
    player.occupationPlayed.push('G158_ProjectServant')
  })
  expect(endRound(s).state.players[0]!.resources.food).toBe(present ? 11 : 8)
})
