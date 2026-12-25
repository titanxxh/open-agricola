import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { resolveNonSkipChoice } from './_helpers/trigger-select'
import { confirmPlayerSwitch } from './_helpers/pending-confirms'
import { goodsOf, ok } from './_helpers/single-card-session'

const id = 'G128_PlowDealMaker'

it.each(['both', 'actor full', 'owner full', 'one food'])('farmland %s', mode => {
  const session = mixedSession(3, (_, p, q) => {
    q.occupationPlayed = [id]
    q.resources.food = mode === 'one food' ? 1 : 2
    if (mode.endsWith('full')) {
      const target = mode === 'owner full' ? q : p
      target.fields = Array.from({ length: 15 }, (_, i) => ({ row: Math.floor(i / 5), col: i % 5, stacks: [] }))
        .filter(f => !target.roomTiles.some(t => t.row === f.row && t.col === f.col))
    }
  })
  let r = session.takeAction(0, 'farmland')
  if (mode === 'actor full') {
    expect(r.ok).toBe(false)
    expect(goodsOf(r, 1).food).toBe(2)
    return
  }
  for (let n = 0; n < 8 && r.interaction.stateId === 'wait' && r.interaction.request.kind !== 'confirm-next-player'; n++) {
    const i = r.interaction
    if (i.request.kind === 'confirm-player-switch') r = confirmPlayerSwitch(session)
    else if (i.request.kind === 'farm-select') r = session.commitSelectionChoice(i.playerIndex, { tile: { row: 0, col: 3 } })
    else {
      expect(i.playerIndex).toBe(1)
      r = resolveNonSkipChoice(session, r)
    }
  }
  ok(r)
  expect(r.state.players.map(p => p.fields.length)).toEqual([1, mode === 'both' ? 1 : mode === 'owner full' ? 13 : 0])
  expect(r.state.players.map(p => p.resources.food)).toEqual([mode === 'both' ? 12 : 10, mode === 'both' ? 0 : mode === 'one food' ? 1 : 2])
})
