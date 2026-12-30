import { expect, it, onTestFinished } from 'vitest'
import type { PlayerState } from '../../shared/contract/types'
import { getFarmyardTilePositions, positionKey } from '../../shared/domain/farm'
import type { SessionResponse } from '../game/authoritative-session'
import { playMinor } from './_helpers/card-regression-session'
import { mixedSession, revealSpace } from './_helpers/classic-mixed-session'
import { assertRejectedUnchanged } from './_helpers/session-assertions'
import { forkSession, loadTestCardImpls } from './_helpers/session-fixtures'
import { ok } from './_helpers/single-card-session'

const site = 'B038_FutureBuildingSite'
const locked = [{ row: 0, col: 0 }, { row: 1, col: 1 }, { row: 2, col: 1 }]

function lockHouseNeighbors(player: PlayerState) {
  player.minorPlayed.push(site)
  player.cardStates[site] = { extraData: { locked } }
}

function sowFields({ interaction }: SessionResponse) {
  if (interaction.stateId !== 'wait' || interaction.request.kind !== 'farm-select'
    || interaction.request.farm.farmType !== 'sow') throw new Error('Expected sow selection')
  return interaction.request.farm.selectableFields
}

it.each([
  ['H118_LandscapeArchitect', 'wood', false],
  ['CWM040_Permaculturist', 'grain', false],
  ['H118_LandscapeArchitect', 'wood', true],
  ['CWM040_Permaculturist', 'grain', true],
] as const)('%s cannot sow %s on reserved spaces, legacy prompt: %s', (card, crop, legacy) => {
  const session = mixedSession(6, (state, player) => {
    revealSpace(state, 'grain-utilization')
    lockHouseNeighbors(player)
    player.occupationPlayed = [card]
    player.resources[crop] = 1
  })
  if (legacy) loadTestCardImpls(session, { [site]: { effect: { id: site } } })
  const pending = ok(session.takeAction(0, 'grain-utilization'))
  expect(sowFields(pending)).toHaveLength(legacy ? 13 : 10)
  const game = legacy ? forkSession(session) : session
  if (legacy) onTestFinished(() => game.dispose())
  const candidates = sowFields(game.getState()).map(({ tile }) => positionKey(tile))
  expect(candidates).toHaveLength(10)
  for (const tile of locked) {
    expect(candidates).not.toContain(positionKey(tile))
    assertRejectedUnchanged(game, () => game.commitSelectionChoice(0, { crops: [{ ...tile, crop }] }))
  }
  const placed = ok(game.commitSelectionChoice(0, { crops: [{ row: 0, col: 1, crop }] }))
  expect(placed.state.players[0]!.farmyardSpaceStates).toContainEqual(expect.objectContaining({
    spaceKey: '0-1', sourceCardId: card, crop: { kind: crop, remaining: 3 },
  }))
})

it.each([false, true])('keeps only non-field crops on a reserved tile, legacy prompt: %s', legacy => {
  const session = mixedSession(6, (state, player) => {
    revealSpace(state, 'grain-utilization')
    lockHouseNeighbors(player)
    player.minorPlayed.push('M111_NoTillFarming')
    player.occupationPlayed.push('H118_LandscapeArchitect')
    Object.assign(player.resources, { wood: 1, grain: 1 })
  })
  if (legacy) loadTestCardImpls(session, { [site]: { effect: { id: site } } })
  const pending = ok(session.takeAction(0, 'grain-utilization'))
  const cropsAt = (response: SessionResponse, key: string) =>
    sowFields(response).find(({ tile }) => positionKey(tile) === key)?.allowedCrops
  if (legacy) expect(cropsAt(pending, '0-0')).toContain('wood')
  const game = legacy ? forkSession(session) : session
  if (legacy) onTestFinished(() => game.dispose())
  const current = game.getState()
  expect(cropsAt(current, '0-0')).toEqual(['grain'])
  expect(cropsAt(current, '0-1')).toEqual(expect.arrayContaining(['wood', 'grain']))
  const placed = ok(game.commitSelectionChoice(0, { crops: [{ row: 0, col: 0, crop: 'grain' }] }))
  expect(placed.state.players[0]!.farmyardSpaceStates).toContainEqual(expect.objectContaining({
    spaceKey: '0-0', sourceCardId: 'M111_NoTillFarming', kind: 'non-field-crop-space',
  }))
})

it.each(['G012_EelFarm', 'CWM064_Bonre', 'CWM081_FishPond'])('%s can only mark an unlocked space', card => {
  const session = mixedSession(6, (state, player) => {
    lockHouseNeighbors(player)
    if (card === 'G012_EelFarm') {
      player.minorPlayed.push(card)
      state.actionSpaces.find(space => space.id === 'fishing')!.resources.food = 2
    } else {
      player.minorHand.push(card)
      Object.assign(player.resources, { wood: 1, clay: 1 })
    }
  })
  const { interaction } = ok(card === 'G012_EelFarm' ? session.takeAction(0, 'fishing') : playMinor(session, card))
  if (interaction.stateId !== 'wait' || interaction.request.kind !== 'selection'
    || interaction.request.selection.kind !== 'farm-position') throw new Error('Expected token placement')
  const tiles = interaction.request.selection.selectablePositions
  expect(tiles).toHaveLength(10)
  for (const tile of locked) expect(tiles).not.toContainEqual(tile)
  assertRejectedUnchanged(session, () => session.commitSelectionChoice(0, { positions: ['0-0'] }))
  const placed = ok(session.commitSelectionChoice(0, { positions: ['0-1'] }))
  expect(placed.state.players[0]!.farmyardSpaceStates).toContainEqual(expect.objectContaining({
    spaceKey: '0-1', sourceCardId: card, blocksPlacement: true,
  }))
})

const well = 'CWM062_BackyardWell'
it.each([false, true])('Backyard Well requires an unlocked house neighbor, other spaces used: %s', full => {
  const session = mixedSession(6, (_state, player) => {
    lockHouseNeighbors(player)
    player.minorPlayed.push(well)
    if (full) {
      const reserved = [...locked, ...player.roomTiles].map(positionKey)
      player.fields = getFarmyardTilePositions(player)
        .filter(tile => !reserved.includes(positionKey(tile))).map(tile => ({ ...tile, stacks: [] }))
    }
  })
  const action = session.getState().interaction.anytimeActions.find(entry => entry.sourceCard === well)
  expect(!!action).toBe(full)
  if (!full) return
  ok(session.takeAnytimeAction(0, action!.id))
  const placed = ok(session.commitSelectionChoice(0, { positions: ['0-0'] }))
  expect(placed.state.players[0]!.farmyardSpaceStates).toContainEqual(expect.objectContaining({
    spaceKey: '0-0', sourceCardId: well,
  }))
})

it('Park Bench counts all eight unused spaces but picks only from the five unlocked ones', () => {
  const card = 'H032_ParkBench'
  for (let tick = 0; tick < 8; tick++) {
    const session = mixedSession(6, (state, player) => {
      state.rngTick = tick
      lockHouseNeighbors(player)
      player.minorHand.push(card)
      player.resources.wood = 1
      player.fields = [1, 2, 3, 4].map(col => ({ row: 0, col, stacks: [] }))
      player.fields.push({ row: 1, col: 4, stacks: [] })
    })
    const placed = ok(playMinor(session, card))
    const bench = placed.state.players[0]!.farmyardSpaceStates?.find(token => token.sourceCardId === card)
    expect(['1-2', '1-3', '2-2', '2-3', '2-4']).toContain(bench?.spaceKey)
  }
})

it('keeps the original Park Bench draw on a still-unused crop space without a site', () => {
  const card = 'H032_ParkBench'
  const draw = (spaceKey?: string) => {
    const session = mixedSession(6, (_state, player) => {
      player.minorHand.push(card)
      player.resources.wood = 1
      player.minorPlayed.push('M111_NoTillFarming')
      if (spaceKey) player.farmyardSpaceStates = [{
        spaceKey, sourceCardId: 'M111_NoTillFarming', kind: 'non-field-crop-space', crop: { kind: 'grain', remaining: 3 },
      }]
    })
    const placed = ok(playMinor(session, card))
    return placed.state.players[0]!.farmyardSpaceStates!.find(entry => entry.sourceCardId === card)!.spaceKey
  }
  const picked = draw()
  expect(draw(picked)).toBe(picked)
})

it('can undo an old Backyard Well prompt when every offered neighbor is now locked', () => {
  const session = mixedSession(6, (_state, player) => {
    lockHouseNeighbors(player)
    player.minorPlayed.push(well)
  })
  loadTestCardImpls(session, { [site]: { effect: { id: site } } })
  const action = session.getState().interaction.anytimeActions.find(entry => entry.sourceCard === well)!
  ok(session.takeAnytimeAction(0, action.id))
  const restored = forkSession(session)
  onTestFinished(() => restored.dispose())
  assertRejectedUnchanged(restored, () => restored.commitSelectionChoice(0, { positions: ['0-0'] }))
  const undone = ok(restored.undoStep())
  expect(undone.state.players[0]!.minorPlayed).toContain(site)
  expect(undone.interaction.anytimeActions.some(entry => entry.sourceCard === well)).toBe(false)
  expect(restored.state.players[0]!.cardStates[well]?.flagged).not.toBe(true)
  expect(restored.state.futureMeeples.some(entry => entry.cardId === well)).toBe(false)
  ok(restored.takeAction(0, 'forest'))
})
