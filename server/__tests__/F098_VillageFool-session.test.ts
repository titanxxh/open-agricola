import { expect, it } from 'vitest'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { mixedSession } from './_helpers/classic-mixed-session'
import { bonusScore } from './_helpers/card-play-lifecycle'
import { autoAdvanceRoundEnd } from './_helpers/round-end'

const id = 'F098_VillageFool'
const occupation = 'A119_FirewoodCollector'
const minor = 'B068_Beanfield'
const nextRound = (stored: number, pick: string, played: string[] = []) => {
  const session = mixedSession(5, (state, player) => {
    player.occupationPlayed = [id]
    player.minorPlayed = played
    player.occupationHand = [occupation]
    player.minorHand = [minor]
    player.cardStates[id] = { counters: { cards: stored } }
    for (const actor of state.players) markAllWorkersUsed(state, actor)
  })
  let asked = 0
  const response = autoAdvanceRoundEnd(session, { onChoice: interaction => {
    const { options } = interaction.request
    const offer = options!.find(({ value }) => value !== '__skip__')!
    if (!offer.value.startsWith('store:')) asked++
    const picked = options!.find(({ value }) => value === (pick === occupation ? 'store:0' : 'store:1'))
    return session.resolveChoice(interaction.playerIndex, pick === '__skip__' ? pick : (picked ?? offer).value)
  } })
  return { response, asked, player: response.state.players[0]! }
}

it.each([[0, 1], [1, 2], [2, 2], [3, 3], [4, 3], [6, 4], [8, 5], [9, 6]])('after %i cards the next one makes the score %i', (stored, score) => {
  const { response, player } = nextRound(stored, stored % 2 ? occupation : minor)
  expect([player.occupationHand, player.minorHand]).toEqual(stored % 2 ? [[], [minor]] : [[occupation], []])
  expect(bonusScore(response, id)).toBe(score)
})

it('may be declined', () => {
  const { response, asked, player } = nextRound(0, '__skip__')
  expect(asked).toBe(1)
  expect([player.occupationHand, player.minorHand]).toEqual([[occupation], [minor]])
  expect(bonusScore(response, id)).toBe(0)
})

it('offers nothing while Lantern House keeps the hand', () => {
  expect(nextRound(0, '__skip__', ['C035_LanternHouse']).asked).toBe(0)
})
