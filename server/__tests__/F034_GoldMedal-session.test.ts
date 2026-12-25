import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { ok } from './_helpers/single-card-session'
import { bonusScore } from './_helpers/card-play-lifecycle'
import { playMinor } from './_helpers/card-regression-session'

const id = 'F034_GoldMedal'

it.each([7, 8])('can be played in round %i only up to round 7', round => {
  const session = mixedSession(round, (_, p) => { p.minorHand = [id] })
  const r = playMinor(session, id)
  expect(r.state.players[0]!.minorPlayed.includes(id)).toBe(round === 7)
  if (round === 8) return
  if (r.interaction.stateId !== 'wait' || r.interaction.request.kind !== 'choice') throw new Error('expected a category choice')
  expect(r.interaction.request.options.map(o => o.value)).toEqual(
    ['grains', 'vegetables', 'sheeps', 'boars', 'cattles', 'fields', 'pastures', 'stables'])
  expect(ok(session.resolveChoice(0, 'boars')).state.players[0]!.cardStates[id]!.extraData!.category).toBe('boars')
})

it.each([[6, 4, 2, 0], [4, 6, 0, 2], [4, 5, 2, 2]])('%i and %i sheep score %i and %i', (own, other, first, second) => {
  const session = mixedSession(8, (s, p, q) => {
    p.minorPlayed = [id]
    p.cardStates[id] = { extraData: { category: 'sheeps' } }
    for (const [player, sheep] of [[p, own], [q, other]] as const) {
      player.resources.sheep = sheep
      player.pastures = [{ id: 'a', animalType: 'sheep', animalCount: sheep, tiles: [0, 1, 2].map(col => ({ row: 0, col: col + 1 })) }]
    }
    expect(s.players).toHaveLength(2)
  })
  const r = ok(session.takeAction(0, 'day-laborer'))
  expect([0, 1].map(i => bonusScore(r, id, i))).toEqual([first, second])
})
