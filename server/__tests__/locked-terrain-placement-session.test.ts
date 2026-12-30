import { afterEach, describe, expect, it } from 'vitest'
import type { PlayerState } from '../../shared/contract/types'
import type { FarmTerrainKind } from '../../shared/moor/types'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { playMinor } from './_helpers/card-regression-session'
import { advanceMoorAuditToRound } from './_helpers/moor-rules-audit'
import { passPreparationExchanges } from './_helpers/session-assertions'
import { createWorkSession, forkSession } from './_helpers/session-fixtures'
import { expectWait, resolveNonSkipChoice } from './_helpers/trigger-select'

const locked = [{ row: 0, col: 0 }, { row: 1, col: 1 }, { row: 2, col: 1 }]
const open = { row: 0, col: 2 }
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

function lockSite(player: PlayerState) {
  player.minorPlayed.push('B038_FutureBuildingSite')
  player.cardStates.B038_FutureBuildingSite = { extraData: { locked } }
}

function setup(card: string, round = 2) {
  const session = createWorkSession({
    options: { enableFarmersOfTheMoor: true, allowIncompleteFarmersOfTheMoorMinorDeal: true },
    configure(state) {
      state.round = round
      for (const player of state.players) {
        player.farmTerrain = []
        Object.assign(player.resources, { food: 20, fuel: 20, wood: 3 })
      }
      const owner = state.players[0]!
      if (card === 'M048_ForestSwamp') {
        owner.minorPlayed = [card]
        owner.improvements = ['Major_Fireplace1', 'Major_ClayOven']
        owner.farmTerrain = [{ ...open, kind: 'moor' }]
      } else {
        owner.minorHand.push(card)
      }
    },
  })
  sessions.push(session)
  return session
}

function positions(response: SessionResponse) {
  const { request } = expectWait(response).interaction
  if (request.kind !== 'selection' || request.selection.kind !== 'farm-position') throw new Error('Expected a terrain selection')
  return request.selection.selectablePositions
}

function checkPlacement(session: GameSession, pending: SessionResponse, kind: FarmTerrainKind) {
  const offered = positions(pending)
  expect(offered).toContainEqual(open)
  for (const tile of locked) expect(offered).not.toContainEqual(tile)
  const rejected = session.commitSelectionChoice(0, { positions: [locked[0]!] })
  expect(rejected.ok).toBe(false)
  expect(rejected.state.players[0]!.farmTerrain).toEqual([])
  expect(rejected.interaction).toEqual(pending.interaction)
  const placed = session.commitSelectionChoice(0, { positions: [open] })
  expect(placed.ok, placed.error).toBe(true)
  expect(placed.state.players[0]!.farmTerrain).toEqual([{ ...open, kind }])
  return placed
}

describe('B038_FutureBuildingSite and terrain placement', () => {
  it.each([
    ['M017_Reforestation', 'forest', ['Major_Well', 'Major_Joinery', 'Major_Pottery']],
    ['M042_DeepPlow', 'moor', ['Major_Well']],
    ['M066_LandParcel', 'forest', []],
  ] as const)('%s excludes locked tiles on purchase and rejects a forged selection', (card, kind, majors) => {
    const session = setup(card)
    const owner = session.state.players[0]!
    lockSite(owner)
    owner.improvements = [...majors]
    const bought = playMinor(session, card)
    const pending = card === 'M042_DeepPlow' ? resolveNonSkipChoice(session, bought) : bought
    checkPlacement(session, pending, kind)
  })

  it.each([
    ['M044_Swamp', 'moor'],
    ['M045_TreeNursery', 'forest'],
    ['M048_ForestSwamp', 'forest'],
    ['M049_SurveyorsMap', 'moor'],
  ] as const)('%s checks the locks at delivery in round 12', (card, kind) => {
    const session = setup(card, card === 'M048_ForestSwamp' ? 8 : 2)
    if (card === 'M048_ForestSwamp') {
      const peat = session.state.farmersOfTheMoor!.specialActionCards.find(entry => entry.actions.includes('cut-peat'))!
      expect(session.takeSpecialAction(0, peat.id, 'cut-peat', { tile: open }).ok).toBe(true)
    } else {
      expect(playMinor(session, card).ok).toBe(true)
    }
    expect(session.state.futureMeeples).toContainEqual(expect.objectContaining({ cardId: card, round: 12, resources: { [kind]: 1 } }))
    lockSite(session.state.players[0]!)
    const delivery = advanceMoorAuditToRound(session, 12)
    const pending = resolveNonSkipChoice(session, delivery)
    const placed = passPreparationExchanges(session, checkPlacement(session, pending, kind))
    expect(placed.state.futureMeeples.some(entry => entry.round === 12 && entry.cardId === card)).toBe(false)
    expect(placed.state.roundPhase).toBe('work')
  })

  it('can finish an old Land Parcel prompt whose saved targets included locked tiles', () => {
    const session = setup('M066_LandParcel')
    const pending = playMinor(session, 'M066_LandParcel')
    expect(positions(pending)).toContainEqual(locked[0])
    lockSite(session.state.players[0]!)
    const restored = forkSession(session)
    sessions.push(restored)
    checkPlacement(restored, restored.getState(), 'forest')
  })
})

it('rechecks the saved tombstone selection before accepting a position', () => {
  const card = 'M064_FamilyBurialPlot'
  const session = setup(card)
  const player = session.state.players[0]!
  player.houseType = 'stone'
  player.resources.stone = 1
  const pending = resolveNonSkipChoice(session, playMinor(session, card))
  expect(positions(pending)).toContainEqual(locked[0])
  lockSite(player)
  const restored = forkSession(session)
  sessions.push(restored)
  expect(positions(restored.getState())).not.toContainEqual(locked[0])
  const rejected = restored.commitSelectionChoice(0, { positions: [locked[0]!] })
  expect(rejected.ok).toBe(false)
  const placed = restored.commitSelectionChoice(0, { positions: [open] })
  expect(placed.ok, placed.error).toBe(true)
  expect(placed.state.players[0]!.farmyardSpaceStates).toContainEqual(expect.objectContaining({
    sourceCardId: card, spaceKey: '0-2', bonusVp: 1,
  }))
})
