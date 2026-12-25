import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { endRound, goodsOf } from './_helpers/single-card-session'

const id = 'H064_WaterMill'
const run = (round: number, owned: boolean, grain: number[], accept: boolean) => {
  const session = mixedSession(round, (s, p) => {
    if (owned) p.minorPlayed = [id]
    s.players.forEach((player, seat) => Object.assign(player.resources, { grain: grain[seat], food: 10 }))
  }, 3)
  const asked: number[] = []
  const r = endRound(session, interaction => {
    asked.push(interaction.playerIndex)
    const options = interaction.request.options!
    const option = options.find(entry => accept ? entry.value !== '__skip__' : entry.value === '__skip__')!
    return session.resolveChoice(interaction.playerIndex, option.value)
  })
  return { asked, food: [0, 1, 2].map(seat => goodsOf(r, seat).food), grain: [0, 1, 2].map(seat => goodsOf(r, seat).grain) }
}

it('lets every player with grain convert one, and the others pay the owner one food', () => {
  expect(run(4, true, [2, 1, 0], true)).toEqual({ asked: [0, 1], food: [6 + 3 + 1, 6 + 2, 6], grain: [1, 0, 0] })
})

it.each([[4, true, false], [5, true, true], [4, false, true]])('changes nothing in round %i (owned %s, accepted %s)', (round, owned, accept) => {
  const r = run(round, owned, [1, 1, 1], accept)
  expect(r.grain).toEqual([1, 1, 1])
  expect(r.food).toEqual(Array.from({ length: 3 }, () => round === 4 ? 6 : 10))
})
