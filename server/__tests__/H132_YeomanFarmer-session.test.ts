import { afterEach, describe, expect, it } from 'vitest'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { computeScores, type PlayerScoreSummary } from '../../shared/domain/scoring'
import type { GameSession } from '../game/authoritative-session'
import { cardSession, disposeCardSessions, endRound, field } from './_helpers/single-card-session'

const CARD_ID = 'H132_YeomanFarmer'
const BASE_CATEGORIES = ['fields', 'pastures', 'grains', 'vegetables', 'sheeps', 'boars', 'cattles'] as const

afterEach(disposeCardSessions)

const scoresOf = (session: GameSession): PlayerScoreSummary[] => session.withCtx(() => computeScores(session.state))
const totalOf = (summary: PlayerScoreSummary, key: string): number | undefined =>
  summary.categories.find((category) => category.key === key)?.total
const pointsFrom = (summary: PlayerScoreSummary, cardId: string): number => summary.categories
  .flatMap((category) => category.entries)
  .reduce((sum, entry) => 'cardId' in entry && entry.cardId === cardId ? sum + entry.score : sum, 0)

const fillFarmyard = (player: PlayerState, unused: number) => {
  const taken = new Set([...player.roomTiles, ...player.pastures.flatMap((pasture) => pasture.tiles)]
    .map(({ row, col }) => `${row}:${col}`))
  const free = [0, 1, 2].flatMap((row) => [0, 1, 2, 3, 4].map((col) => ({ row, col })))
    .filter(({ row, col }) => !taken.has(`${row}:${col}`))
  player.fields = free.slice(0, free.length - unused).map(({ row, col }) => field(row, col))
}

const setup = (configure: (owner: PlayerState, other: PlayerState, state: GameState) => void) =>
  cardSession({ round: 14 }, (owner, state) => {
    owner.occupationPlayed = [CARD_ID]
    configure(owner, state.players[1]!, state)
  })

describe('H132_YeomanFarmer', () => {
  it('drops every negative score except unused spaces and begging tokens', () => {
    const session = setup((owner, other) => {
      for (const player of [owner, other]) {
        player.pastures = []
        player.resources.begging = 1
        player.minorPlayed = ['D040_Cesspit', 'F114_GardeningEnthusiast']
        player.cardStates = { F114_GardeningEnthusiast: { extraData: { missing: 2 } } }
        player.parentCards = { mother: 'PR01', father: null }
      }
    })

    const [owner, other] = scoresOf(session)

    for (const key of BASE_CATEGORIES) {
      expect(totalOf(owner!, key), key).toBe(0)
      expect(totalOf(other!, key), key).toBe(-1)
    }
    expect([totalOf(owner!, 'empty'), totalOf(owner!, 'beggings')]).toEqual([-13, -3])
    expect([totalOf(other!, 'empty'), totalOf(other!, 'beggings')]).toEqual([-13, -3])
    expect([pointsFrom(owner!, 'D040_Cesspit'), pointsFrom(other!, 'D040_Cesspit')]).toEqual([0, -1])
    expect([pointsFrom(owner!, 'F114_GardeningEnthusiast'), pointsFrom(other!, 'F114_GardeningEnthusiast')]).toEqual([0, -2])
    expect([pointsFrom(owner!, 'PR01'), pointsFrom(other!, 'PR01')]).toEqual([0, -0.75])
    expect(owner!.total - other!.total).toBe(7 + 1 + 2 + 0.75)
  })

  it('lets other scoring cards read the exempt scores', () => {
    const session = setup((owner, other) => {
      for (const player of [owner, other]) {
        fillFarmyard(player, 2)
        player.resources.begging = 1
        player.minorPlayed = ['C031_WritingChamber', 'H031_TamePony']
      }
      other.minorPlayed.push('F034_GoldMedal')
      other.occupationPlayed = ['G135_Capitalist']
      other.cardStates = {
        F034_GoldMedal: { extraData: { category: 'sheeps' } },
        G135_Capitalist: { extraData: { category: 'sheeps' } },
      }
    })

    const [owner, other] = scoresOf(session)

    expect(pointsFrom(owner!, 'C031_WritingChamber')).toBe(5)
    expect(pointsFrom(other!, 'C031_WritingChamber')).toBe(7)
    expect([pointsFrom(owner!, 'H031_TamePony'), pointsFrom(other!, 'H031_TamePony')]).toEqual([0, 2])
    expect([pointsFrom(owner!, 'F034_GoldMedal'), pointsFrom(other!, 'F034_GoldMedal')]).toEqual([2, 0])
    expect([pointsFrom(owner!, 'G135_Capitalist'), pointsFrom(other!, 'G135_Capitalist')]).toEqual([0, -1])
  })

  it('picks the best bonus combination without the exempt negative points', () => {
    const session = setup((owner, other) => {
      owner.occupationPlayed.push('E124_MayorCandidate')
      other.occupationPlayed = ['E124_MayorCandidate']
      for (const player of [owner, other]) {
        player.minorPlayed = ['G036_ClayWorkersShop', 'CWM086_GlassblowersShop']
        Object.assign(player.resources, { wood: 2, clay: 5, stone: 0 })
      }
    })

    const [owner, other] = scoresOf(session)

    expect([totalOf(owner!, 'cardBonusVp'), totalOf(other!, 'cardBonusVp')]).toEqual([3, 2])
    expect([pointsFrom(owner!, 'E124_MayorCandidate'), pointsFrom(other!, 'E124_MayorCandidate')]).toEqual([0, 0])
  })

  it('gives the owner Constable points when only exempt negatives remain', () => {
    const session = setup((owner, other, state) => {
      for (const player of state.players) {
        player.pastures = []
        fillFarmyard(player, 0)
      }
      other.occupationPlayed = ['C135_Constable']
    })

    const [owner, other] = scoresOf(session)

    expect(pointsFrom(owner!, 'C135_Constable')).toBe(3)
    expect(pointsFrom(other!, 'C135_Constable')).toBe(0)
  })

  it('keeps every negative score while the card is only in hand', () => {
    const session = setup((owner, other) => {
      owner.occupationPlayed = []
      owner.occupationHand = [CARD_ID]
      for (const player of [owner, other]) player.minorPlayed = ['D040_Cesspit']
    })

    const [owner, other] = scoresOf(session)

    expect(owner!.categories).toEqual(other!.categories)
    expect(owner!.total).toBe(other!.total)
  })

  it('applies to the final score at the end of round 14', () => {
    const session = setup((owner, other) => {
      for (const player of [owner, other]) player.resources.food = 4
    })

    const response = endRound(session)

    expect(response.interaction.stateId).toBe('gameover')
    if (response.interaction.stateId !== 'gameover') return
    const totals = new Map(response.interaction.scores?.map(({ playerId, total }) => [playerId, total]))
    const [owner, other] = response.state.players
    expect(totals.get(owner!.id)! - totals.get(other!.id)!).toBe(6)
  })
})
