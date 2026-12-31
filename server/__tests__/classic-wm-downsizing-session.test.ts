import { setupMoorAudit } from './_helpers/moor-rules-audit'
import { addFarmyardExtension } from '../../shared/domain/farm-operations'
import { afterEach, describe, expect, it } from 'vitest'
import { CWM060_Attic } from '../../shared/cards/classic/CWM/CWM060_Attic'
import { CWM075_Downsizing } from '../../shared/cards/classic/CWM/CWM075_Downsizing'
import { writeCardExtraData } from '../../shared/cards/helpers/card-state'
import type { GameState } from '../../shared/contract/types'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { sessionOptions } from './_helpers/card-regression-session'
import { confirmTurns } from './_helpers/classic-fl'
import { assertUndoRestored, undoRuleSnapshot } from './_helpers/session-assertions'
import { createWorkSession } from './_helpers/session-fixtures'

const DOWNSIZING = CWM075_Downsizing.meta.id
const ATTIC = CWM060_Attic.meta.id
const SPACE_0_3 = ['H-0-3', 'H-1-3', 'V-0-3', 'V-0-4']
const NINE_FENCES = ['H-0-3', 'H-0-4', 'V-0-5', 'H-1-4', 'V-1-4', 'H-2-3', 'V-1-3', 'V-0-3', 'H-1-3']

const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach((session) => session.dispose()))

function setup(configure: (state: GameState) => void = () => {}) {
  const session = createWorkSession({
    seed: 750,
    configure: (state) => {
      state.round = 5
      const index = state.roundActionOrder.indexOf('fencing')
      const first = state.roundActionOrder[0]!
      state.roundActionOrder[0] = 'fencing'
      if (index > 0) state.roundActionOrder[index] = first
      const player = state.players[0]!
      player.minorPlayed = [DOWNSIZING]
      player.roomTiles = [{ row: 2, col: 0 }, { row: 1, col: 0 }, { row: 0, col: 0 }]
      player.rooms = 3
      player.resources.wood = 1
      configure(state)
    },
  })
  sessions.push(session)
  return session
}

function fenceEdges(session: GameSession, edges: readonly string[], player = 0): SessionResponse {
  const offered = session.takeAction(player, 'fencing')
  expect(offered.ok, offered.error).toBe(true)
  const response = session.commitSelectionChoice(player, { edges: [...edges] })
  expect(response.ok, response.error).toBe(true)
  return response
}

const atticScore = (response: Pick<SessionResponse, 'scores'>) =>
  response.scores[0]!.categories.find((category) => category.key === 'cardBonusVp')?.entries
    ?.find((entry) => 'cardId' in entry && entry.cardId === ATTIC)?.score ?? 0

const paymentOptions = (response: SessionResponse) => sessionOptions(response).flatMap((option) =>
  option.effectPreview?.kind === 'payment' ? [{ value: option.value, paid: option.effectPreview.resourcesPaid }] : [])

describe('CWM075_Downsizing session', () => {
  it('trades a built Wooden room for up to 7 free fences beyond the first, once', () => {
    const session = setup((state) => {
      const player = state.players[0]!
      player.resources.sheep = 1
      player.houseAnimals = { '0-0': 'sheep' }
    })
    const response = fenceEdges(session, SPACE_0_3)
    const owner = response.state.players[0]!
    expect(owner.resources.wood).toBe(0)
    expect(owner.fenceSegments).toHaveLength(4)
    expect(owner.rooms).toBe(2)
    expect(owner.roomTiles).toEqual([{ row: 2, col: 0 }, { row: 1, col: 0 }])
    expect(Object.values(owner.houseAnimals)).toEqual(['sheep'])
    expect(owner.cardStates?.[DOWNSIZING]?.flagged).toBe(true)
    const detail = response.state.log.find((entry) => entry.key === 'log.actionDetail')
    expect(detail?.params?.detailParts).toMatchObject({ costs: { wood: 1 }, bonusSources: [DOWNSIZING] })
    expect(response.state.events.filter((event) => event.type === 'farm.tilesRemoved')).toEqual([
      expect.objectContaining({ sourceCardId: DOWNSIZING, removedTiles: [{ playerId: owner.id, row: 0, col: 0, kind: 'room' }] }),
    ])
  })

  it('frees at most 7 fences', () => {
    const session = setup((state) => {
      state.players[0]!.resources.wood = 2
    })
    const response = fenceEdges(session, NINE_FENCES)
    const owner = response.state.players[0]!
    expect(owner.fenceSegments).toHaveLength(9)
    expect(owner.pastures).toHaveLength(2)
    expect(owner.resources.wood).toBe(0)
    expect(owner.rooms).toBe(2)
  })

  it('offers the trade beside the ordinary payment, and declining keeps the room and the card ready', () => {
    const session = setup((state) => {
      state.players[0]!.resources.wood = 4
    })
    const prompt = fenceEdges(session, SPACE_0_3)
    const options = paymentOptions(prompt)
    expect(options.map((option) => option.paid.wood).sort()).toEqual([1, 4])
    const ordinary = options.find((option) => option.paid.wood === 4)!
    const paid = session.resolveChoice(0, ordinary.value)
    expect(paid.ok, paid.error).toBe(true)
    const owner = paid.state.players[0]!
    expect(owner.resources.wood).toBe(0)
    expect(owner.rooms).toBe(3)
    expect(owner.cardStates?.[DOWNSIZING]?.flagged).not.toBe(true)
  })

  it.each([true, false])('combines Briar Hedge and Sawhorse with room return available=%s', available => {
    const session = setup(state => {
      state.round = 12
      const player = state.players[0]!
      player.minorPlayed.push('E016_BriarHedge', 'H076_Sawhorse')
      if (!available) player.cardStates[DOWNSIZING] = { flagged: true }
    })
    const edges = ['H-0-2', 'H-0-3', 'H-0-4', 'H-1-2', 'H-1-3', 'H-1-4', 'V-0-2', 'V-0-5']
    expect(session.takeAction(0, 'fencing').ok).toBe(true)
    const result = session.commitSelectionChoice(0, { edges })
    expect(result.ok, result.error).toBe(available)
    if (!available) expect(result.error).toBe('NOT_ENOUGH_WOOD')
    const owner = result.state.players[0]!
    expect(owner.resources.wood).toBe(1)
    expect(owner.fenceSegments).toHaveLength(available ? 8 : 0)
    expect(owner.rooms).toBe(available ? 2 : 3)
    expect(owner.cardStates[DOWNSIZING]?.flagged).toBe(true)
  })

  it('asks which room to return when several qualify', () => {
    const session = setup((state) => {
      const player = state.players[0]!
      player.roomTiles = [{ row: 2, col: 0 }, { row: 1, col: 0 }, { row: 0, col: 0 }, { row: 2, col: 1 }]
      player.rooms = 4
    })
    const prompt = fenceEdges(session, SPACE_0_3)
    expect(prompt.interaction).toMatchObject({
      stateId: 'wait', playerIndex: 0, sourceCard: DOWNSIZING,
      request: { kind: 'selection', selection: { selectablePositions: [{ row: 0, col: 0 }, { row: 2, col: 1 }] } },
    })
    const returned = session.commitSelectionChoice(0, { positions: ['2-1'] })
    expect(returned.ok, returned.error).toBe(true)
    expect(returned.state.players[0]!.roomTiles).toEqual([{ row: 2, col: 0 }, { row: 1, col: 0 }, { row: 0, col: 0 }])
  })

  it('takes the Attic wood of the returned room with it', () => {
    const session = setup((state) => {
      const player = state.players[0]!
      player.minorPlayed.push(ATTIC)
      writeCardExtraData(player, ATTIC, 'woodRooms', ['0-0'])
    })
    expect(atticScore(session.getState())).toBe(1)
    const response = fenceEdges(session, SPACE_0_3)
    expect(response.state.players[0]!.cardStates?.[ATTIC]?.extraData?.woodRooms).toEqual([])
    expect(atticScore(response)).toBe(0)
  })

  it.each([
    ['only the starting rooms', (state: GameState) => {
      state.players[0]!.roomTiles = [{ row: 2, col: 0 }, { row: 1, col: 0 }]
      state.players[0]!.rooms = 2
    }],
    ['a clay house', (state: GameState) => { state.players[0]!.houseType = 'clay' }],
    ['the card already used', (state: GameState) => { state.players[0]!.cardStates = { [DOWNSIZING]: { flagged: true } } }],
    ['a single fence', () => {}],
  ])('stays silent with %s', (label, configure) => {
    const session = setup((state) => {
      state.players[0]!.resources.wood = 4
      configure(state)
    })
    const edges = label === 'a single fence' ? ['H-0-3'] : SPACE_0_3
    if (label === 'a single fence') {
      session.loadState({ ...session.getState().state, players: session.getState().state.players.map((player, index) =>
        index === 0 ? { ...player, fenceSegments: ['H-1-3', 'V-0-3', 'V-0-4'].map((edge) => ({ edge, type: 'fence' as const, source: { kind: 'own' as const, ownerPlayerId: player.id } })) } : player) })
    }
    const response = fenceEdges(session, edges)
    expect(paymentOptions(response)).toEqual([])
    const owner = response.state.players[0]!
    expect(owner.rooms).toBe(label === 'only the starting rooms' ? 2 : 3)
    expect(owner.resources.wood).toBe(4 - edges.length)
  })

  it('does not react to another player fencing', () => {
    const session = setup((state) => {
      const other = state.players[1]!
      other.minorPlayed = ['__test_placeholder__']
      other.roomTiles = [{ row: 2, col: 0 }, { row: 1, col: 0 }, { row: 0, col: 0 }]
      other.rooms = 3
      other.resources.wood = 4
    })
    confirmTurns(session, session.takeAction(0, 'day-laborer'))
    const response = fenceEdges(session, SPACE_0_3, 1)
    expect(response.state.players[1]!.rooms).toBe(3)
    expect(response.state.players[1]!.resources.wood).toBe(0)
    expect(response.state.players[0]!.cardStates?.[DOWNSIZING]?.flagged).not.toBe(true)
  })

  it('restores the room, fences and card state on undo', () => {
    const session = setup()
    const before = undoRuleSnapshot(session.getState())
    fenceEdges(session, SPACE_0_3)
    assertUndoRestored(before, session.undoAction())
  })
})

describe('rooms built on a farm extension', () => {
  const left = { row: 1, col: -1 }
  const extension = 'M050_FarmExtension'
  function extendedRoom() {
    const session = setupMoorAudit(2, 10)
    sessions.push(session)
    const player = session.state.players[0]!
    player.minorPlayed = [extension]
    expect(addFarmyardExtension(player, extension, [left, { row: 2, col: -1 }])).toBe(true)
    player.roomTiles.push(left)
    player.rooms = 3
    return session
  }

  it.each([true, false])('removes the actual room before granting the discount (choice=%s)', choose => {
    const session = extendedRoom()
    const player = session.state.players[0]!
    player.minorPlayed.push(DOWNSIZING)
    player.resources.wood = 1
    if (choose) {
      player.rooms++
      player.roomTiles.push({ row: 2, col: 1 })
    }
    session.loadState(session.state)
    let response = fenceEdges(session, SPACE_0_3)
    if (choose) response = session.commitSelectionChoice(0, { positions: [left] })
    expect(response.ok, response.error).toBe(true)
    const owner = response.state.players[0]!
    expect(owner.roomTiles).not.toContainEqual(left)
    expect(owner.roomTiles).toContainEqual({ row: 1, col: 0 })
    expect(owner.rooms).toBe(choose ? 3 : 2)
    expect(owner.resources.wood).toBe(0)
    expect(owner.fenceSegments).toHaveLength(4)
  })

  it.each([
    [ATTIC, 'wood'],
    ['CWM050_TapestryWeaver', 'food'],
    ['CWM071_Cookies', 'food'],
  ])('shows the %s room marker on the left extension after reload', (card, resource) => {
    const session = extendedRoom()
    const player = session.state.players[0]!
    if (card === 'CWM050_TapestryWeaver') player.occupationPlayed = [card]
    else player.minorPlayed.push(card)
    player.cardStates[card] = { extraData: { [resource + 'Rooms']: ['1--1'] } }
    session.loadState(session.state)
    const owner = session.buildSyncPayload(session.getState(), []).state.players[0]!
    expect(owner.cardStatePresentation?.[card]?.farmTerrainMarkers).toEqual([{ ...left, kind: resource }])
  })
})
