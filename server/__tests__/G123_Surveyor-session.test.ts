import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { goodsOf, offersCard, ok } from './_helpers/single-card-session'

const id = 'G123_Surveyor'

it.each([
  [[[0], [1]], true], [[[0], ['forest']], false], [[[0, 'forest'], [1]], false], [[[0, 1], [2]], true],
] as [(number | string)[][], boolean][])('people on %j are offered resources: %s', (people, offered) => {
  const session = mixedSession(6, (s, p, q) => {
    p.occupationPlayed = [id]
    const place = (player: typeof p, index: number, space: number | string) => s.actionSpaces
      .find(a => a.id === (typeof space === 'number' ? s.roundActionOrder[space] : space))!.takenBy.push({ playerId: player.id, workerId: player.workers[index]!.id })
    for (const player of s.players) for (const worker of player.workers) if (worker.isActive) worker.isAvailable = false
    people.forEach((spaces, index) => spaces.forEach(space => place(p, index, space)))
    place(q, 0, 'day-laborer'); place(q, 1, 'fishing')
    Object.assign(p.resources, { wood: 0, clay: 0, reed: 0, stone: 0 })
  })
  let r = ok(session.performRoundEnd())
  expect(offersCard(r, id)).toBe(offered)
  if (!offered || r.interaction.stateId !== 'wait' || r.interaction.request.kind !== 'choice') return
  expect(r.interaction.request.options).toHaveLength(4)
  r = ok(session.resolveChoice(0, r.interaction.request.options[0]!.value))
  expect(goodsOf(r)).toMatchObject({ wood: 0, clay: 1, reed: 1, stone: 1 })
})
