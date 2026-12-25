import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { goodsOf } from './_helpers/single-card-session'

const id = 'H073_Manure'

it.each(['accept', 'skip', 'harvest'])('private field phase %s', mode => {
  const session = mixedSession(mode === 'harvest' ? 7 : 6, (s, p) => {
    p.minorPlayed = [id]
    p.occupationPlayed = ['A118_Treegardener']
    p.fields = [{ row: 0, col: 0, stacks: [{ kind: 'grain', remaining: 3 }] }]
    for (const actor of s.players) markAllWorkersUsed(s, actor)
  })
  const r = autoAdvanceRoundEnd(session, { onChoice: i => {
    if (i.request.kind !== 'choice') return
    const option = i.request.options?.find(o => (o.value !== '__skip__') === (mode === 'accept'))
    if (option) return session.resolveChoice(i.playerIndex, option.value)
  } })
  expect(goodsOf(r)).toMatchObject({ grain: Number(mode !== 'skip'), wood: Number(mode === 'harvest') })
  expect(r.state.players[0]!.fields[0]!.stacks[0]!.remaining).toBe(mode === 'skip' ? 3 : 2)
})
