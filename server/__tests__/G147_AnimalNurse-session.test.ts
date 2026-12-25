import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { resolveNonSkipChoice } from './_helpers/trigger-select'

const id = 'G147_AnimalNurse'

it.each(['discard', 'free', 'one parent', 'no food', 'own'])('breed receipt %s', mode => {
  const session = mixedSession(4, (s, p, q) => {
    p.occupationPlayed = [id]
    if (mode === 'no food') p.resources.food = 4
    if (mode === 'free') { p.stableTiles = [{ row: 0, col: 1 }]; p.resources.sheep = 1; p.houseAnimals = { '2-0': 'sheep' } }
    const breeder = mode === 'own' ? p : q
    breeder.resources.sheep = mode === 'one parent' ? 1 : 2
    breeder.pastures = [{ id: 'p1', tiles: [{ row: 0, col: 2 }], animalType: 'sheep', animalCount: breeder.resources.sheep }]
    breeder.houseAnimals = { '2-0': 'boar' }
    breeder.resources.boar = 1
    for (const who of s.players) markAllWorkersUsed(s, who)
  })
  const r = autoAdvanceRoundEnd(session, { onChoice: () => resolveNonSkipChoice(session, session.getState()) })
  const [p, q] = r.state.players
  expect(p!.resources.sheep).toBe(mode === 'free' || mode === 'own' ? 2 : Number(mode === 'discard'))
  expect(p!.resources.food).toBe(mode === 'no food' ? 0 : mode === 'discard' ? 4 : 6)
  if (mode === 'discard') expect(q!.resources.sheep).toBe(2)
})
