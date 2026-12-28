import { afterEach, describe, expect, it } from 'vitest'
import { moveMajorImprovementToSupplyTop } from '../../shared/cards/major/supply'
import { choose, playImprovement, playOccupation } from './_helpers/card-play-lifecycle'
import { cardSession, disposeCardSessions, endRound, goodsOf, ok, scheduled } from './_helpers/single-card-session'

const id = 'G140_Acater'
afterEach(disposeCardSessions)

const food = (rounds: number[]) => rounds.map(round => [round, { food: 1 }])

const wellSession = (seat: number) => cardSession({ round: 3, reveal: ['major-improvement'] }, (player, state) => {
  player.occupationPlayed = [id]
  state.currentPlayerIndex = seat
  Object.assign(state.players[seat]!.resources, { wood: 1, stone: 3 })
})

describe('G140 Acater', () => {
  it('adds 1 food to each round space its owner places food on and pays it out at the start of that round', () => {
    const s = wellSession(0)
    const built = playImprovement(s, 'Major_Well')
    expect(built.state.players[0]!.improvements).toContain('Major_Well')
    expect(scheduled(built, 'Major_Well')).toEqual(food([4, 5, 6, 7, 8]))
    expect(scheduled(built, id)).toEqual(food([4, 5, 6, 7, 8]))
    const next = endRound(s)
    expect(next.state.round).toBe(4)
    expect(goodsOf(next).food).toBe(2)
    expect(scheduled(next, id)).toEqual(food([5, 6, 7, 8]))
  })

  it('adds food only to the spaces that get food', () => {
    const s = cardSession({ round: 6 }, player => {
      player.occupationPlayed = [id]
      player.minorPlayed = ['H078_ReedKnife']
      player.resources.reed = 2
    })
    ok(s.takeAction(0, 'farmland'))
    ok(s.takeAnytimeAction(0, 'discard-goods'))
    const r = ok(s.commitSelectionChoice(0, { resourceCounts: { reed: 2 } }))
    expect(scheduled(r, 'H078_ReedKnife')).toEqual([[7, { food: 1 }], [8, { food: 1 }], [9, { reed: 1 }]])
    expect(scheduled(r, id)).toEqual(food([7, 8]))
  })

  it('keeps its food unconditional when the placing card attaches a condition to its own food', () => {
    const s = cardSession({ round: 12, moor: true, reveal: ['major-improvement'] }, (player, state) => {
      player.occupationPlayed = [id]
      Object.assign(player.resources, { wood: 2, clay: 1, reed: 1 })
      moveMajorImprovementToSupplyTop(state, 'Major_Moor_RidingStables')
    })
    const built = playImprovement(s, 'Major_Moor_RidingStables')
    expect(built.state.players[0]!.improvements).toContain('Major_Moor_RidingStables')
    expect(scheduled(built, 'Major_Moor_RidingStables')).toEqual(food([13, 14]))
    expect(scheduled(built, id)).toEqual(food([13, 14]))
    const next = endRound(s, (interaction, session) => interaction.request.kind === 'select-trigger'
      ? session.resolveChoice(interaction.playerIndex, id) : undefined)
    expect(next.state.round).toBe(13)
    expect(goodsOf(next).horse).toBe(0)
    expect(goodsOf(next).food).toBe(1)
  })

  it('adds nothing to food placed from its owner\'s own supply', () => {
    const s = cardSession({ round: 3 }, player => {
      player.occupationPlayed = [id]
      player.occupationHand = ['B093_Confidant']
      player.resources.food = 3
    })
    let r = playOccupation(s, 'B093_Confidant')
    if (!r.state.futureMeeples.some(entry => entry.cardId === 'B093_Confidant')) {
      const two = r.interaction.stateId === 'wait' ? r.interaction.request.options?.[0] : undefined
      r = choose(s, r, two!.value)
    }
    expect(goodsOf(r).food).toBe(0)
    expect(scheduled(r, 'B093_Confidant')).toEqual(food([4, 5]))
    expect(scheduled(r, id)).toEqual([])
  })

  it('adds nothing to food another player places', () => {
    const r = playImprovement(wellSession(1), 'Major_Well', 'major-improvement', 1)
    expect(scheduled(r, 'Major_Well')).toEqual(food([4, 5, 6, 7, 8]))
    expect(scheduled(r, id)).toEqual([])
  })

  it('adds nothing when no food is placed', () => {
    const s = cardSession({ round: 3 }, player => {
      player.occupationPlayed = [id]
      player.occupationHand = ['C118_WoodCollector']
      player.resources.food = 1
    })
    const r = playOccupation(s, 'C118_WoodCollector')
    expect(r.state.players[0]!.occupationPlayed).toContain('C118_WoodCollector')
    expect(scheduled(r, 'C118_WoodCollector').length).toBeGreaterThan(0)
    expect(scheduled(r, id)).toEqual([])
  })
})
