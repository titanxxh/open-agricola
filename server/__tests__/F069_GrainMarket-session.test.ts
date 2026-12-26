import { afterEach, expect, it } from 'vitest'
import type { PlayerState } from '../../shared/contract/types'
import type { GameSession } from '../game/authoritative-session'
import { accept, cardSession, disposeCardSessions, endRound, field, goodsOf, offersCard, playMinor, settle } from './_helpers/single-card-session'

const id = 'F069_GrainMarket'
afterEach(disposeCardSessions)

const harvest = (fields: PlayerState['fields'], choice: (values: string[]) => string, configure?: (player: PlayerState) => void) => {
  const session: GameSession = cardSession({ round: 4 }, (player, state) => {
    for (const seat of state.players) seat.resources.food = 10
    player.pastures = []
    player.minorPlayed = [id]
    player.fields = fields
    configure?.(player)
  })
  const asked: string[][] = []
  const response = endRound(session, interaction => {
    if (interaction.sourceCard !== id) return undefined
    const values = (interaction.request.options ?? []).map(option => option.value)
    asked.push(values)
    return session.resolveChoice(interaction.playerIndex, choice(values))
  })
  return { response, asked }
}
const take = (values: string[]) => values.find(value => value !== '__skip__')!

it('turns exactly 1 grain into 1 vegetable once, however many fields were harvested', () => {
  const { response, asked } = harvest([field(0, 1, 'grain', 3), field(0, 2, 'grain', 2)], take)
  expect(asked).toHaveLength(1)
  expect(goodsOf(response)).toMatchObject({ grain: 1, vegetable: 1 })
  expect(response.state.events.filter(event => event.type === 'resource.exchanged' && event.sourceCardId === id)).toHaveLength(1)
})

it('may be declined', () => {
  const { response, asked } = harvest([field(0, 1, 'grain', 3)], () => '__skip__')
  expect(asked).toHaveLength(1)
  expect(goodsOf(response)).toMatchObject({ grain: 1, vegetable: 0 })
})

it('works for an extra harvest and again in the harvest of the round', () => {
  const session = cardSession({ round: 4 }, (player, state) => {
    for (const seat of state.players) seat.resources.food = 10
    player.pastures = []
    player.minorPlayed = [id]
    player.minorHand = ['E025_BumperCrop']
    player.fields = [field(0, 1, 'grain', 3), field(0, 2, 'grain', 2)]
  })
  const extra = playMinor(session, 'E025_BumperCrop')
  expect(offersCard(extra, id)).toBe(true)
  expect(goodsOf(accept(session, extra))).toMatchObject({ grain: 1, vegetable: 1 })
  let asked = 0
  const response = endRound(session, interaction => {
    if (interaction.sourceCard !== id) return undefined
    asked += 1
    return session.resolveChoice(interaction.playerIndex, take((interaction.request.options ?? []).map(option => option.value)))
  })
  expect(asked).toBe(1)
  expect(goodsOf(response)).toMatchObject({ grain: 2, vegetable: 2 })
})

it.each([
  ['only vegetables are harvested', [field(0, 1, 'vegetable', 2)], 3],
  ['nothing is harvested', [field(0, 1)], 3],
])('stays silent when %s, even with grain in supply', (_name, fields, grain) => {
  const { asked, response } = harvest(fields, take, player => { player.resources.grain = grain })
  expect(asked).toEqual([])
  expect(goodsOf(response).grain).toBe(grain)
})

it.each([[3, true], [2, false]])('with %i grain fields it can be played: %s', (count, allowed) => {
  const session = cardSession({}, player => {
    player.pastures = []
    player.minorHand = [id]
    player.fields = [0, 1, 2].slice(0, count).map(col => field(0, col, 'grain', 1))
  })
  expect(settle(session, playMinor(session, id)).state.players[0]!.minorPlayed.includes(id)).toBe(allowed)
})
