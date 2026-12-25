import { afterEach, describe, expect, it } from 'vitest'
import { playImprovement, playOccupation } from './_helpers/card-play-lifecycle'
import { cardSession, disposeCardSessions, scheduled } from './_helpers/single-card-session'

const CARD_ID = 'H104_KitchenMaid'
afterEach(disposeCardSessions)

describe('H104 Kitchen Maid', () => {
  const GOODS = [{ grain: 1 }, { food: 1 }]
  const setup = (round: number, improvements: string[]) => cardSession({ round, reveal: ['major-improvement'] }, player => {
    player.occupationHand = [CARD_ID]
    player.improvements = improvements
  })
  const plan = (rounds: number[]) => rounds.map((round, index) => [round, GOODS[index % 2]!])

  it.each([
    { round: 5, rounds: [6, 8, 10, 12, 14] },
    { round: 10, rounds: [12, 14] },
  ])('positive: with a Cooking Hearth in round $round it alternates grain and food on rounds $rounds', ({ round, rounds }) => {
    const response = playOccupation(setup(round, ['Major_CookingHearth1']), CARD_ID)
    expect(scheduled(response, CARD_ID)).toEqual(plan(rounds))
  })

  it('positive: building a Cooking Hearth later places the goods once', () => {
    const session = cardSession({ round: 9, reveal: ['major-improvement'] }, player => {
      player.occupationPlayed = [CARD_ID]
      player.resources.clay = 4
    })
    const response = playImprovement(session, 'Major_CookingHearth1')
    expect(response.state.players[0]!.improvements).toContain('Major_CookingHearth1')
    expect(scheduled(response, CARD_ID)).toEqual(plan([10, 12, 14]))
  })

  it('negative: a Fireplace places nothing', () => {
    const response = playOccupation(setup(5, ['Major_Fireplace1']), CARD_ID)
    expect(response.state.players[0]!.occupationPlayed).toContain(CARD_ID)
    expect(scheduled(response, CARD_ID)).toEqual([])
  })
})
