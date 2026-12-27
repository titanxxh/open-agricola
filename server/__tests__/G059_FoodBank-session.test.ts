import { afterEach, describe, expect, it } from 'vitest'
import type { PlayerState } from '../../shared/contract/types'
import { openRoundForSpace } from '../../shared/actions/helpers/placement-availability'
import { getAvailableStableSupplyCount } from '../../shared/domain/supply-tokens'
import type { GameSession } from '../game/authoritative-session'
import { restoreSession } from './_helpers/card-play-lifecycle'
import { cardSession, disposeCardSessions, goodsOf, nextTurn, ok, playMinor, use, waiting } from './_helpers/single-card-session'

const id = 'G059_FoodBank'
afterEach(disposeCardSessions)

const start = (configure: (player: PlayerState) => void = () => {}) => cardSession({ round: 2 }, player => {
  player.minorHand = [id]
  player.occupationPlayed = ['fixture-occupation']
  player.resources.wood = 2
  configure(player)
})
const owning = (configure: (player: PlayerState) => void = () => {}) => cardSession({ round: 2 }, player => {
  player.minorPlayed = [id]
  player.cardStates[id] = { extraData: { reservedActionSpaces: ['fishing'] } }
  configure(player)
})
const stablesLeft = (session: GameSession, seat = 0) =>
  session.withCtx(() => getAvailableStableSupplyCount(session.state, session.state.players[seat]!))

describe('G059 Food Bank', () => {
  it('places one stable from the supply on a revealed space for good', () => {
    const session = start()
    const offered = playMinor(session, id)
    const { playerIndex, sourceCard, request } = waiting(offered)
    expect([playerIndex, sourceCard, request.kind]).toEqual([0, id, 'choice'])
    const unrevealed = session.state.actionSpaces.find(space => openRoundForSpace(session.state, space) > 2)!
    const values = (request.options ?? []).map(option => option.value)
    expect(values).toContain('food-bank:fishing')
    expect(values).not.toContain(`food-bank:${unrevealed.id}`)
    expect(values.some(value => value.startsWith('food-bank:card-worker:'))).toBe(false)
    expect(goodsOf(offered).wood).toBe(0)
    expect(stablesLeft(session)).toBe(3)

    expect(session.resolveChoice(0, `food-bank:${unrevealed.id}`).ok).toBe(false)
    const placed = ok(session.resolveChoice(0, 'food-bank:fishing'))
    expect(placed.state.players[0]!.minorPlayed).toContain(id)
    expect(placed.state.players[0]!.cardStates[id]?.extraData?.reservedActionSpaces).toEqual(['fishing'])
    expect(placed.interaction.stateId === 'wait' && placed.interaction.sourceCard === id).toBe(false)
    expect(stablesLeft(restoreSession(session))).toBe(3)
  })

  it('gives the owner one food each time another player uses the marked space', () => {
    const session = owning()
    const turn = use(session, 'day-laborer')
    const food = goodsOf(turn).food
    const used = nextTurn(session, turn, 'fishing')
    expect(goodsOf(used).food - food).toBe(1)
    expect(used.interaction.stateId === 'wait' && used.interaction.sourceCard === id).toBe(false)
  })

  it('gives nothing when the owner uses the marked space or another player uses a different space', () => {
    const own = owning()
    const fishing = own.state.actionSpaces.find(space => space.id === 'fishing')!.resources.food ?? 0
    expect(goodsOf(use(own, 'fishing')).food).toBe(fishing)

    const other = owning()
    const turn = use(other, 'day-laborer')
    const food = goodsOf(turn).food
    expect(goodsOf(nextTurn(other, turn, 'grain-seeds')).food).toBe(food)
  })

  it('cannot be played without a stable in the supply', () => {
    const session = start(player => {
      player.supplyTokensConsumed = { stable: 4 }
    })
    const response = playMinor(session, id)
    expect(response.state.players[0]!.minorHand).toContain(id)
    expect(response.state.players[0]!.minorPlayed).not.toContain(id)
  })
})
