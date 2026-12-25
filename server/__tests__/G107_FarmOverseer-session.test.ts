import { afterEach, expect, it } from 'vitest'
import type { GameState } from '../../shared/contract/types'
import { cardSession, disposeCardSessions, ok } from './_helpers/single-card-session'

afterEach(disposeCardSessions)

function special(st: GameState, seat: number, present: boolean) {
  const p = st.players[seat]!
  p.fields = [0, 1, 2, 3].map(n => ({ row: Math.floor(n / 2), col: 1 + (n % 2), stacks: [] }))
  p.occupationPlayed = ['B085_FarmHand']
  if (present) p.cardStates = { B085_FarmHand: { extraData: { position: { row: 0, col: 1 } } } }
}

it.each([true, false])('G107 special stable %s on plow', present => {
  const s = cardSession({ round: 5 }, (player, state) => {
    player.pastures = []
    for (const participant of state.players) participant.resources.food = 12
    special(state, 0, present)
    player.occupationPlayed.push('G107_FarmOverseer')
  })
  ok(s.takeAction(0, 'farmland'))
  const r = ok(s.commitSelectionChoice(0, { tile: { row: 0, col: 3 } }))
  expect(r.state.players[0]!.resources.food).toBe(12 + Number(present))
})

it('G107 counts field tiles once when building two stables together', () => {
  const session = cardSession({}, player => {
    player.occupationPlayed = ['G107_FarmOverseer']
    player.fields = [1, 2, 3].map(col => ({ row: 2, col, stacks: [] }))
    player.resources.wood = 4
  })
  ok(session.takeAction(0, 'farm-expansion'))
  const response = ok(
    session.commitSelectionChoice(0, {
      stables: [
        { row: 0, col: 1 },
        { row: 0, col: 2 },
      ],
    }),
  )
  expect(response.state.players[0]!.resources.food).toBe(3)
})
