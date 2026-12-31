import { expect, it, onTestFinished } from 'vitest'
import type { PlayerState } from '../../shared/contract/types'
import { getEnclosingEdges } from '../../shared/domain/farmyard-regions'
import type { GameSession } from '../game/authoritative-session'
import { playMinor } from './_helpers/card-regression-session'
import { assertRejectedUnchanged } from './_helpers/session-assertions'
import { createWorkSession, revealRoundSpaces } from './_helpers/session-fixtures'
import { ok } from './_helpers/single-card-session'
import { resolveNonSkipChoice, resolveSkipChoice } from './_helpers/trigger-select'

const RESERVE = 'M038_NatureReserve'
const ARCHAEOLOGY = 'M070_MoorArchaeology'
const PASTURE = { row: 0, col: 3 }
const MOOR = { row: 0, col: 4 }
const AROUND_MOOR = ['H-0-4', 'H-1-4', 'V-0-5']
const BELOW_PASTURE = ['H-2-3', 'V-1-3', 'V-1-4']

const setup = () => {
  const session = createWorkSession({
    options: { playerCount: 2, enableFarmersOfTheMoor: true, allowIncompleteFarmersOfTheMoorMinorDeal: true },
    configure(state) {
      state.round = 12
      revealRoundSpaces(state, 'fencing')
      const player = state.players[0]!
      player.houseType = 'clay'
      player.minorHand = [RESERVE]
      player.minorPlayed = [ARCHAEOLOGY]
      player.farmTerrain = [{ ...MOOR, kind: 'moor' }]
      player.pastures = [{ id: 'pasture-1', tiles: [PASTURE], animalType: null, animalCount: 0 }]
      player.fenceSegments = getEnclosingEdges([PASTURE], player)
        .map(edge => ({ edge, type: 'fence', source: { kind: 'own', ownerPlayerId: player.id } }))
      Object.assign(player.resources, { wood: 10, food: 5 })
    },
  })
  onTestFinished(() => session.dispose())
  return session
}

const letOtherPlayerAct = (session: GameSession, space: string) => {
  ok(session.resolveChoice(0, 'confirm'))
  ok(session.takeAction(1, space))
  ok(session.resolveChoice(1, 'confirm'))
}

const cutPeat = (session: GameSession) => {
  const special = session.state.farmersOfTheMoor!.specialActionCards.find(card => card.actions.includes('cut-peat'))!
  return ok(session.takeSpecialAction(0, special.id, 'cut-peat', { tile: MOOR }))
}

const pastureTiles = (player: PlayerState) => player.pastures.map(({ tiles }) => tiles)

it.each([
  { placesFence: true, before: [[PASTURE]] },
  { placesFence: false, before: [[PASTURE], [MOOR]] },
])('lets the owner fence elsewhere after clearing the reserve, fence placed on it: $placesFence', ({ placesFence, before }) => {
  const session = setup()
  playMinor(session, RESERVE)
  ok(session.commitSelectionChoice(0, { edges: AROUND_MOOR }))
  letOtherPlayerAct(session, 'day-laborer')
  cutPeat(session)
  const offer = ok(session.resolveChoice(0, ARCHAEOLOGY))
  const cleared = ok(placesFence ? resolveNonSkipChoice(session, offer) : resolveSkipChoice(session, offer)).state.players[0]!
  expect(cleared.farmyardSpaceStates?.some(({ blocksPlacement }) => blocksPlacement) ?? false).toBe(placesFence)
  expect(pastureTiles(cleared)).toEqual(before)
  letOtherPlayerAct(session, 'grain-seeds')

  expect(session.getActionAvailability(0).fencing).toBe(true)
  ok(session.takeAction(0, 'fencing'))
  const built = ok(session.commitSelectionChoice(0, { edges: BELOW_PASTURE })).state.players[0]!
  expect(pastureTiles(built)).toHaveLength(before.length + 1)
  expect(pastureTiles(built)).toEqual(expect.arrayContaining([...before, [{ row: 1, col: 3 }]]))
  expect(built.resources.wood).toBe(7)
})

it('still refuses to enclose a space that was blocked before', () => {
  const session = setup()
  ok(resolveNonSkipChoice(session, cutPeat(session)))
  letOtherPlayerAct(session, 'day-laborer')

  ok(session.takeAction(0, 'fencing'))
  assertRejectedUnchanged(session, () => session.commitSelectionChoice(0, { edges: AROUND_MOOR }))
  const built = ok(session.commitSelectionChoice(0, { edges: BELOW_PASTURE })).state.players[0]!
  expect(pastureTiles(built)).toHaveLength(2)
})
