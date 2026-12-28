import { afterEach, describe, expect, it } from 'vitest'
import type { PlayerState } from '../../shared/contract/types'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { bonusScore } from './_helpers/card-play-lifecycle'
import { playMinor } from './_helpers/card-regression-session'
import { mixedSession } from './_helpers/classic-mixed-session'
import { cardSession, disposeCardSessions, endRound, field, goodsOf, ok } from './_helpers/single-card-session'

const id = 'G153_HenKeeper'
type Interaction = Extract<SessionResponse['interaction'], { stateId: 'wait' }>
type Answer = (interaction: Interaction, session: GameSession) => SessionResponse | undefined
afterEach(disposeCardSessions)

const onCard = (r: SessionResponse, seat = 0) => r.state.players[seat]!.cardStates[id]?.counters?.grain ?? 0
const grainCategory = (r: SessionResponse, seat = 0) => r.scores?.[seat]?.categories.find(category => category.key === 'grains')?.quantity
const hold = (player: PlayerState, grain: number) => {
  player.occupationPlayed = [...player.occupationPlayed, id]
  player.cardStates[id] = { ...player.cardStates[id], counters: { grain } }
}
const placeOptions = (interaction: Interaction) => (interaction.request.options ?? []).filter(option => option.value !== '__skip__')

const harvest = (configure: (player: PlayerState) => void, answer: Answer) => {
  const prompts: Interaction[] = []
  const session = cardSession({ round: 4 }, (player, state) => {
    player.occupationPlayed = [id]
    for (const seat of state.players) seat.resources.food = 10
    configure(player)
  })
  const r = endRound(session, (interaction, current) => {
    if (interaction.sourceCard === id) prompts.push(interaction)
    return answer(interaction, current)
  })
  return { r, prompts, session }
}
const shownCounters = (session: GameSession) =>
  session.buildSyncPayload(session.getState(), ['p2']).state.players[0]!.cardStatePresentation?.[id]?.counters
const placeAll: Answer = (interaction, session) => interaction.sourceCard === id
  ? session.resolveChoice(interaction.playerIndex, placeOptions(interaction).at(-1)!.value)
  : undefined
const decline: Answer = (interaction, session) => interaction.sourceCard === id
  ? session.resolveChoice(interaction.playerIndex, '__skip__')
  : undefined

describe('G153 Hen Keeper', () => {
  it('places harvested grain on the card, where it still counts and scores', () => {
    const { r, prompts, session } = harvest(player => {
      player.fields = [field(0, 1, 'grain', 2), field(0, 2, 'grain', 3)]
    }, placeAll)
    expect(prompts.map(placeOptions).map(options => options.length)).toEqual([2])
    expect(onCard(r)).toBe(2)
    expect(shownCounters(session)).toEqual({ grain: 2 })
    expect(goodsOf(r).grain).toBe(0)
    expect(grainCategory(r)).toBe(5)
    expect(bonusScore(r, id)).toBe(1)
  })

  it('keeps the grain in the supply when declined', () => {
    const { r } = harvest(player => {
      player.fields = [field(0, 1, 'grain', 2), field(0, 2, 'grain', 3)]
    }, decline)
    expect(onCard(r)).toBe(0)
    expect(goodsOf(r).grain).toBe(2)
  })

  it('asks a single question for a single harvested grain', () => {
    const { r, prompts } = harvest(player => {
      player.fields = [field(0, 1, 'grain', 1)]
    }, placeAll)
    expect(prompts.map(placeOptions).map(options => options.length)).toEqual([1])
    expect(onCard(r)).toBe(1)
  })

  it('does not offer grain taken from the general supply instead of the field', () => {
    const { r, prompts } = harvest(player => {
      player.minorPlayed = ['G067_GiantScarecrow']
      player.fields = [field(0, 1, 'grain', 2)]
    }, placeAll)
    expect(prompts).toEqual([])
    expect(goodsOf(r).grain).toBe(1)
    expect(onCard(r)).toBe(0)
  })

  it.each([[1, 0], [2, 1], [4, 2], [6, 3], [7, 3]])('with %i grain on the card scores %i and counts it as grain', (grain, score) => {
    const session = mixedSession(8, (_, p) => {
      p.resources.grain = 0
      hold(p, grain)
    })
    const r = ok(session.takeAction(0, 'day-laborer'))
    expect(bonusScore(r, id)).toBe(score)
    expect(grainCategory(r)).toBe(grain)
  })

  it('counts toward the most grain of Grain Lover', () => {
    const session = mixedSession(8, (s, p, q) => {
      p.occupationPlayed = ['F128_GrainLover']
      p.resources.grain = 2
      q.resources.grain = 0
      hold(q, 4)
      s.players[2]!.resources.grain = 3
    }, 3)
    const r = ok(session.takeAction(0, 'day-laborer'))
    expect([0, 1, 2].map(seat => bonusScore(r, 'F128_GrainLover', seat))).toEqual([0, 2, 0])
  })

  it.each([[2, 1], [0, 0]])('pairs %i grain on the card with vegetables for Storeroom', (grain, score) => {
    const session = mixedSession(8, (_, p) => {
      p.minorPlayed = ['D031_Storeroom']
      Object.assign(p.resources, { grain: 0, vegetable: 2 })
      hold(p, grain)
    })
    const r = ok(session.takeAction(0, 'day-laborer'))
    expect(bonusScore(r, 'D031_Storeroom')).toBe(score)
  })

  it.each([[1, true], [0, false]])('with %i grain on the card meets the 1 Grain prerequisite of Coarse Grain: %s', (grain, played) => {
    const session = mixedSession(6, (_, p) => {
      p.minorHand = ['G048_CoarseGrain']
      Object.assign(p.resources, { grain: 0, wood: 2 })
      hold(p, grain)
    })
    playMinor(session, 'G048_CoarseGrain')
    expect(session.state.players[0]!.minorPlayed.includes('G048_CoarseGrain')).toBe(played)
  })
})
