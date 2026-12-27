import '../../shared/cards/register-all'
import { afterEach, expect, it } from 'vitest'
import type { PlayerState } from '../../shared/contract/types'
import { restoreSession } from './_helpers/card-play-lifecycle'
import {
  accept, cardSession, disposeCardSessions, goodsOf, offersCard, ok, playMinor, select, settle, skip,
} from './_helpers/single-card-session'
import { openRound } from './_helpers/whole-round'

const id = 'G014_ExpansionPlans'
afterEach(disposeCardSessions)

const plans = (round: number, configure: (player: PlayerState) => void = () => {}) => {
  const session = cardSession({ round }, player => {
    player.houseType = 'stone'
    player.minorHand = [id]
    player.resources.food = 30
    configure(player)
  })
  return session
}
const planned = (session: ReturnType<typeof plans>) => settle(session, playMinor(session, id)).state.futureMeeples
  .filter(({ cardId }) => cardId === id).map(({ round, roomType }) => [round, roomType])
const due = (houseType: PlayerState['houseType'] = 'stone', configure: (player: PlayerState) => void = () => {}) => {
  const session = cardSession({ round: 5 }, (player, state) => {
    player.houseType = houseType
    player.minorPlayed = [id]
    configure(player)
    state.futureMeeples = [{ id: 'plans', cardId: id, playerId: player.id, round: 6, actionId: null, resources: {}, roomType: 'stone' }]
  })
  return { session, response: openRound(session) }
}

it.each([[1, [[5, 'stone']]], [10, [[14, 'stone']]], [11, []]])('played in round %i schedules %j', (round, expected) => {
  expect(planned(plans(round))).toEqual(expected)
})

it.each<[string, (player: PlayerState) => void]>([
  ['two clay rooms', player => { player.houseType = 'clay' }],
  ['three stone rooms', player => {
    player.rooms = 3
    player.roomTiles.push({ row: 0, col: 0 })
  }],
])('cannot be played with %s', (_name, configure) => {
  const session = plans(1, configure)
  expect(playMinor(session, id).state.players[0]!.minorPlayed).not.toContain(id)
})

it('builds the room for free on a space the owner chooses, after a reload', () => {
  const { session, response } = due()
  expect(offersCard(response, id)).toBe(true)
  const restored = restoreSession((accept(session, response), session))
  const built = settle(restored, ok(restored.commitSelectionChoice(0, { rooms: [{ row: 1, col: 1 }] })))
  expect(built.state.players[0]!.roomTiles).toContainEqual({ row: 1, col: 1 })
  expect(built.state.players[0]!.rooms).toBe(3)
  expect(goodsOf(built)).toMatchObject({ stone: 0, reed: 0 })
  expect(offersCard(built, id)).toBe(false)
  restored.dispose()
})

it('builds at most one room', () => {
  const { session, response } = due()
  const opened = accept(session, response)
  const both = session.commitSelectionChoice(0, { rooms: [{ row: 1, col: 1 }, { row: 0, col: 0 }] })
  expect(both.ok).toBe(false)
  expect(select(session, opened, { rooms: [{ row: 0, col: 0 }] }).state.players[0]!.rooms).toBe(3)
})

it('lets the owner decline', () => {
  const { session, response } = due()
  const declined = skip(session, response)
  expect(declined.state.players[0]!.rooms).toBe(2)
  expect(declined.state.futureMeeples).toEqual([])
})

it('offers nothing when the house has no space to grow', () => {
  const { response } = due('stone', player => {
    player.fields = [[0, 0], [0, 1], [0, 2], [1, 1], [1, 2], [2, 1], [2, 2], [2, 3], [2, 4]].map(([row, col]) => ({ row: row!, col: col!, stacks: [] }))
  })
  expect(offersCard(response, id)).toBe(false)
})
