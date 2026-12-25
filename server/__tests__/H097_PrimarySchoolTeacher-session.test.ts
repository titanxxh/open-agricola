import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { setNewbornCount, markAllWorkersUsed } from '../../shared/domain/player'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { goodsOf } from './_helpers/single-card-session'

const id = 'H097_PrimarySchoolTeacher'

it.each(['lessons', 'lessons-3', 'skip', 'no newborn', 'empty hand'])('returning home %s', mode => {
  const target = 'A116_WoodCutter'
  const session = mixedSession(6, (s, p) => {
    p.occupationPlayed = [id]
    p.resources.food = 0
    if (mode !== 'empty hand') p.occupationHand = [target]
    if (mode !== 'no newborn') setNewbornCount(p, 1)
    for (const actor of s.players) markAllWorkersUsed(s, actor)
  }, 3)
  const r = autoAdvanceRoundEnd(session, { onChoice: i => {
    const opts = i.request.options!
    if (opts[0]?.value === target) return session.resolveChoice(i.playerIndex, target)
    expect(opts).toHaveLength(3)
    const choice = opts.find(o => mode === 'skip' ? o.value === '__skip__'
      : o.effectPreview?.kind === 'payment' && o.effectPreview.resourcesPaid?.food === (mode === 'lessons' ? 1 : 2))
    if (!choice) throw Error(JSON.stringify(opts).slice(0, 500))
    return session.resolveChoice(i.playerIndex, choice.value)
  } })
  expect(goodsOf(r).food).toBe(mode === 'no newborn' || mode === 'lessons-3' ? 0 : mode === 'lessons' ? 1 : 2)
  expect(r.state.players[0]!.occupationPlayed.includes(target)).toBe(mode.startsWith('lessons'))
})
