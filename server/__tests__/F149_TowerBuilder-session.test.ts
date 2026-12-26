import { afterEach, expect, it } from 'vitest'
import type { FarmTilePosition, GameState, PlayerState } from '../../shared/contract/types'
import { createPlayerActionSpaces } from '../../shared/cards/player-action-space'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { accept, cardSession, disposeCardSessions, offers, ok, select, skip } from './_helpers/single-card-session'

const id = 'F149_TowerBuilder'
afterEach(disposeCardSessions)

type Setup = { cards?: string[]; ownRooms?: number; otherRooms?: number; players?: number; configure?: (player: PlayerState, state: GameState) => void }
const SPOTS: FarmTilePosition[] = [{ row: 0, col: 0 }, { row: 0, col: 1 }]

const setup = ({ cards = [], ownRooms = 2, otherRooms = 3, players = 2, configure }: Setup = {}) =>
  cardSession({ round: 5, players }, (player, state) => {
    for (const seat of state.players) {
      seat.pastures = []
      seat.rooms = seat === player ? ownRooms : otherRooms
      seat.roomTiles.push(...SPOTS.slice(0, seat.rooms - 2))
    }
    player.occupationPlayed = [id, ...cards]
    Object.assign(player.resources, { wood: 15, reed: 6 })
    state.actionSpaces.push(...createPlayerActionSpaces(state))
    configure?.(player, state)
  })

const choose = (session: GameSession, response: SessionResponse, label: string): SessionResponse => {
  if (response.interaction.stateId !== 'wait') throw new Error('expected a choice')
  const option = response.interaction.request.options?.find(entry => entry.labelKey === label)
  expect(option, JSON.stringify(response.interaction)).toBeDefined()
  return ok(session.resolveChoice(response.interaction.playerIndex, option!.value))
}
const offersRoom = (response: SessionResponse) => response.interaction.stateId === 'wait'
  && (response.interaction.request.options ?? []).some(option => option.labelKey === 'actions.construct.name' && option.value.startsWith('flow-'))
const openRooms = (session: GameSession): SessionResponse =>
  choose(session, ok(session.takeAction(0, 'farm-expansion')), 'actions.construct.name')
const build = (session: GameSession, response: SessionResponse, ...rooms: FarmTilePosition[]) => select(session, response, { rooms })

it.each([[[{ row: 1, col: 1 }], 10], [[{ row: 2, col: 1 }, { row: 1, col: 1 }], 5]])(
  'after building %j it adds exactly 1 free room', (rooms, wood) => {
    const session = setup()
    const offered = build(session, openRooms(session), ...rooms)
    expect(offersRoom(offered)).toBe(true)
    const pending = accept(session, offered)
    expect(session.commitSelectionChoice(0, { rooms: [{ row: 0, col: 2 }, { row: 1, col: 2 }] }).ok).toBe(false)
    const built = build(session, pending, { row: 0, col: 0 })
    expect(built.state.players[0]!.rooms).toBe(3 + rooms.length)
    expect(built.state.players[0]!.resources).toMatchObject({ wood, reed: 6 - 2 * rooms.length })
    expect(offersRoom(built)).toBe(false)
  })

it('may be declined', () => {
  const session = setup()
  const declined = skip(session, build(session, openRooms(session), { row: 0, col: 0 }))
  expect(declined.state.players[0]!.rooms).toBe(3)
  expect(offersRoom(declined)).toBe(false)
})

it.each([
  ['another player also has 2 rooms', { otherRooms: 2 }],
  ['the owner starts with 3 rooms', { ownRooms: 3 }],
])('stays silent when %s', (_name, options) => {
  const session = setup(options)
  const built = build(session, openRooms(session), { row: 1, col: 1 })
  expect(built.state.players[0]!.rooms).toBe((('ownRooms' in options ? options.ownRooms : 2) ?? 2) + 1)
  expect(offersRoom(built)).toBe(false)
})

it('counts a room built with a card that replaces the action of the space', () => {
  const session = setup({ cards: ['F145_Miser'] })
  const menu = choose(session, ok(session.takeAction(0, 'farm-expansion')), 'ui.interactionActionOrReplace')
  const built = build(session, choose(session, menu, 'actions.construct.name'), { row: 0, col: 0 })
  expect(offersRoom(built)).toBe(true)
})

it('counts the Build Rooms action of a card that is an action space', () => {
  const session = setup({ cards: ['D127_HardworkingMan'] })
  const built = build(session, choose(session, ok(session.takeAction(0, 'D127_HardworkingMan')), 'actions.construct.name'), { row: 0, col: 0 })
  expect(offersRoom(built)).toBe(true)
})

it('ignores a room that a card effect grants on a space without a Build Rooms action', () => {
  const session = setup({ cards: ['A149_HouseArtist'], players: 4 })
  const offered = ok(session.takeAction(0, 'traveling-players'))
  expect(offers(offered).length).toBeGreaterThan(0)
  const built = build(session, accept(session, offered), { row: 0, col: 0 })
  expect(built.state.players[0]!.rooms).toBe(3)
  expect(offersRoom(built)).toBe(false)
})
