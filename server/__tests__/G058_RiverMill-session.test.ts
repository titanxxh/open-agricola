import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { bonusScore } from './_helpers/card-play-lifecycle'
import { endRound, goodsOf, storedOn } from './_helpers/single-card-session'

const id = 'G058_RiverMill'
const run = (round: number, owned: boolean, grain: number[], accept: boolean, stored = 0) => {
  const session = mixedSession(round, (s, p) => {
    if (owned) p.minorPlayed = [id]
    p.cardStates[id] = { counters: { grain: stored } }
    s.players.forEach((player, seat) => Object.assign(player.resources, { grain: grain[seat], food: 10 }))
  }, 3)
  const asked: number[] = []
  const r = endRound(session, interaction => {
    asked.push(interaction.playerIndex)
    const option = interaction.request.options!.find(entry => accept ? entry.value !== '__skip__' : entry.value === '__skip__')!
    return session.resolveChoice(interaction.playerIndex, option.value)
  })
  return { r, asked, food: [0, 1, 2].map(seat => goodsOf(r, seat).food), grain: [0, 1, 2].map(seat => goodsOf(r, seat).grain) }
}

it('lets each player convert one grain, which stays on the card and scores', () => {
  const { r, ...result } = run(4, true, [2, 1, 0], true, 1)
  expect(result).toEqual({ asked: [0, 1], food: [10, 10, 6], grain: [1, 0, 0] })
  expect([storedOn(r, id, 'grain'), bonusScore(r, id)]).toEqual([3, 1])
})

it.each([[4, true, false], [5, true, true], [4, false, true]])('changes nothing in round %i (owned %s, accepted %s)', (round, owned, accept) => {
  const { r, ...result } = run(round, owned, [1, 1, 1], accept, 1)
  expect(result.grain).toEqual([1, 1, 1])
  expect(result.food).toEqual(Array.from({ length: 3 }, () => round === 4 ? 6 : 10))
  if (owned) expect([storedOn(r, id, 'grain'), bonusScore(r, id)]).toEqual([1, 0])
})
