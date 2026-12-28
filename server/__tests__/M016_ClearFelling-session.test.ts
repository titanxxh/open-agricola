import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { createWorkSession, revealRoundSpaces } from './_helpers/session-fixtures'
import { setWorkersAtHome } from '../../shared/domain/player'

const CARD_ID = 'M016_ClearFelling'
const FILLER = '__test_placeholder__'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach((session) => session.dispose()))

const setup = () => {
  const session = createWorkSession({
    seed: 9112,
    options: { playerCount: 2, enableFarmersOfTheMoor: true, allowIncompleteFarmersOfTheMoorMinorDeal: true },
    configure: (state) => {
      state.round = 12
      state.currentPlayerIndex = 0
      revealRoundSpaces(state, 'pig-market')
      state.players.forEach((player, index) => {
        setWorkersAtHome(state, player, index === 0 ? 2 : 0)
        player.minorHand = [FILLER]
        player.occupationHand = [FILLER]
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        player.fields = []
        player.pastures = []
        player.fenceSegments = []
        player.stableTiles = []
        player.stableAnimals = {}
        player.houseAnimals = {}
        Object.assign(player.resources, {
          wood: 0, clay: 0, reed: 0, stone: 0, food: 10,
          grain: 0, vegetable: 0, sheep: 0, boar: 0, cattle: 0, begging: 0,
        })
      })
      const owner = state.players[0]!
      owner.minorHand = [CARD_ID]
      owner.minorPlayed = ['M034_HomeWood']
      owner.farmTerrain = [{ row: 0, col: 0, kind: 'forest' }, { row: 0, col: 1, kind: 'forest' }]
      state.actionSpaces.find((space) => space.id === 'pig-market')!.resources.boar = 1
    },
  })
  sessions.push(session)
  return session
}

const options = (response: SessionResponse) => response.interaction.stateId === 'wait'
  ? response.interaction.request.options ?? []
  : []

const confirmIfNeeded = (session: GameSession, response: SessionResponse) =>
  response.interaction.stateId === 'wait' && response.interaction.request.kind === 'confirm-next-player'
    ? session.resolveChoice(response.interaction.playerIndex, 'confirm')
    : response

const placeBoarInHomeWood = (session: GameSession) => {
  const market = session.takeAction(0, 'pig-market')
  expect(market.interaction.stateId === 'wait' && market.interaction.request.kind).toBe('animal-reorg')
  const placed = confirmIfNeeded(session, session.resolveChoice(0, 'confirm', [{
    id: 'card:M034_HomeWood@0-0', zoneType: 'card', animalType: 'boar', animalCount: 1, animalCounts: { boar: 1 },
  }] as unknown as Record<string, unknown>))
  expect(placed.ok, placed.error).toBe(true)
  expect(placed.state.players[0]!.cardStates.M034_HomeWood?.extraData?.animalCountsByZone).toBeDefined()
}

const playClearFelling = (session: GameSession) => {
  let response = session.takeAction(0, 'meeting-place')
  for (let step = 0; step < 4 && response.ok && !options(response).some((option) => option.value === CARD_ID); step += 1) {
    const branch = options(response).find((option) => option.value.includes('improvement'))
    if (!branch) break
    response = session.resolveChoice(0, branch.value)
  }
  if (options(response).some((option) => option.value === CARD_ID)) response = session.resolveChoice(0, CARD_ID)
  expect(response.interaction.stateId === 'wait' && response.interaction.sourceCard, JSON.stringify(response.interaction)).toBe(CARD_ID)
  return response
}

const selectablePositions = (response: SessionResponse) => response.interaction.stateId === 'wait'
  ? response.interaction.request.selection?.selectablePositions
  : undefined

describe('M016 Clear Felling', () => {
  it('M016 S1: a forest holding a Home Wood animal is not offered', () => {
    const session = setup()
    placeBoarInHomeWood(session)

    const purchase = playClearFelling(session)

    expect(purchase.state.players[0]!.resources.wood).toBe(2)
    expect(selectablePositions(purchase)).toEqual([{ row: 0, col: 1 }])
    expect(session.commitSelectionChoice(0, { positions: [{ row: 0, col: 0 }] }).ok).toBe(false)
    const converted = session.commitSelectionChoice(0, { positions: [{ row: 0, col: 1 }] })
    expect(converted.ok, converted.error).toBe(true)
    expect(converted.interaction.stateId === 'wait' && converted.interaction.request.kind).not.toBe('animal-reorg')
    expect(converted.state.players[0]!.farmTerrain).toEqual([
      { row: 0, col: 0, kind: 'forest' },
      { row: 0, col: 1, kind: 'moor' },
    ])
  })

  it('M016 S2: without an animal on them both forests are offered', () => {
    const session = setup()

    const purchase = playClearFelling(session)

    expect(selectablePositions(purchase)).toEqual([{ row: 0, col: 0 }, { row: 0, col: 1 }])
    const converted = session.commitSelectionChoice(0, { positions: [{ row: 0, col: 0 }, { row: 0, col: 1 }] })
    expect(converted.ok, converted.error).toBe(true)
    expect(converted.state.players[0]!.farmTerrain).toEqual([
      { row: 0, col: 0, kind: 'moor' },
      { row: 0, col: 1, kind: 'moor' },
    ])
  })
})
