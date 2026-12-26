import { expect, it } from 'vitest'
import { inactiveWorkersInSupply, setActiveWorkerCount } from '../../shared/domain/player'
import { mixedSession } from './_helpers/classic-mixed-session'
import { offers, ok } from './_helpers/single-card-session'

const id = 'CWM033_LadyinWaiting'

it.each([[4, 5, false], [4, 4, true], [5, 5, true]])('in round %i with %i people it can be played: %s', (round, family, playable) => {
  const session = mixedSession(round, (_, player) => {
    player.occupationHand = [id, 'A119_FirewoodCollector']
    setActiveWorkerCount(player, family)
  }, 3)
  const option = offers(ok(session.takeAction(0, 'lessons-3'))).find(({ value }) => value === id)
  expect(option !== undefined && option.disabled !== true).toBe(playable)
  if (!playable) return
  const player = ok(session.resolveChoice(0, id)).state.players[0]!
  expect(player.occupationPlayed).toContain(id)
  expect(inactiveWorkersInSupply(player)).toHaveLength(0)
})
