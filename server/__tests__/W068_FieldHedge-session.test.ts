import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { deriveVirtualTileCol } from '../../shared/cards/helpers/card-field'
import { getFarmyardTilePositions, positionKey } from '../../shared/domain/farm'
import { irrigationVariants, ownMill } from './_helpers/irrigation-fixtures'
import { revealRoundSpaces } from './_helpers/session-fixtures'
import {
  at, changedGoods, disposeIrrigationSessions, expectOffer, expectReactions, expectSameAfterUndoAndRestore, expectTurnEnd, farmer,
  irrigationGame, manualOrderGame, offeredTiles, pickTiles, react, tree,
} from './_helpers/irrigation-card-session'
import { accept, field, ok, skip, waiting } from './_helpers/single-card-session'

const CARD_ID = 'W068_FieldHedge'
type Crop = 'grain' | 'vegetable' | 'wood'
type Sowing = { row: number; col: number; crop: Crop }
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W068 Field Hedge: %s', (_name, options) => {
  const game = (configure: (state: GameState, player: PlayerState) => void = () => {}, create = irrigationGame) => create((state, player) => {
    revealRoundSpaces(state, 'grain-utilization')
    player.minorPlayed = [CARD_ID]
    player.fields = [field(0, 4), field(1, 4)]
    Object.assign(player.resources, { grain: 2, vegetable: 2, wood: 0 })
    configure(state, player)
  }, options)
  const sow = (session: GameSession, ...crops: Sowing[]): SessionResponse => {
    ok(session.takeAction(0, 'grain-utilization'))
    return ok(session.commitSelectionChoice(0, { crops: crops as { row: number; col: number; crop: 'grain' }[] }))
  }
  const grain = { row: 0, col: 4, crop: 'grain' as const }

  it('positive: plants exactly 1 free tree after sowing grain, by the rules for planting', () => {
    const session = game((_state, player) => { player.fruitTrees = [tree(0, 2)] })
    const gained = changedGoods(session)
    const offered = sow(session, grain, { row: 1, col: 4, crop: 'grain' })
    expectOffer(offered, CARD_ID)
    expect(offeredTiles(accept(session, offered))).toEqual([at(0, 1), at(0, 3), at(1, 2)])
    expect(session.commitSelectionChoice(0, { positions: [at(0, 1), at(0, 3)] }).ok).toBe(false)
    expectTurnEnd(pickTiles(session, [at(0, 3)]))
    expect(farmer(session).fruitTrees).toEqual([tree(0, 2), tree(0, 3)])
    expect(gained()).toEqual({ grain: -2 })
  })

  it('positive: sowing grain on a card that is a field counts, and one possible space is taken without a question', () => {
    const session = game((_state, player) => {
      player.minorPlayed.push('E070_CropRotationField')
      const kept = [...player.roomTiles, at(0, 1)].map(positionKey)
      player.fields = getFarmyardTilePositions(player).filter(tile => !kept.includes(positionKey(tile))).map(({ row, col }) => field(row, col))
    })
    accept(session, sow(session, { ...at(-1, deriveVirtualTileCol('E070_CropRotationField', 0)), crop: 'grain' }))
    expect(farmer(session).fruitTrees).toEqual([tree(0, 1)])
  })

  it('comes back after undo and continues in a restored session', () => {
    const session = game()
    expectSameAfterUndoAndRestore(session, () => sow(session, grain), (entry, offered) => {
      accept(entry, offered)
      expectTurnEnd(pickTiles(entry, [at(2, 4)]))
      expect(farmer(entry)).toMatchObject({ fruitTrees: [tree(2, 4)], resources: { grain: 1, fruit: 0 } })
    })
  })

  it('shares its window with B054_Tumbrel', () => {
    const session = game((_state, player) => {
      player.minorPlayed = [CARD_ID, 'B054_Tumbrel']
      player.stableTiles = [at(2, 2)]
    }, manualOrderGame)
    const offered = sow(session, grain)
    expectReactions(offered, [CARD_ID, 'B054_Tumbrel'])
    accept(session, react(session, offered, CARD_ID))
    expect(farmer(session).resources.food).toBe(20)
    expectTurnEnd(pickTiles(session, [at(2, 4)]))
    expect(farmer(session).resources.food).toBe(21)
  })

  it('negative: nothing for vegetables, wood outside fields, a limited sowing, when declined or in the hand', () => {
    expectTurnEnd(sow(game(), { row: 0, col: 4, crop: 'vegetable' }))

    const architect = game((_state, player) => {
      player.occupationPlayed = ['H118_LandscapeArchitect']
      player.resources.wood = 1
    })
    expectTurnEnd(sow(architect, { row: 0, col: 2, crop: 'wood' }))
    expect(farmer(architect).farmyardSpaceStates).toHaveLength(1)

    const mill = game(state => ownMill(state, 1, 'Grain', 'grain-seeds'))
    const seeds = ok(mill.takeAction(0, 'grain-seeds'))
    ok(mill.resolveChoice(0, waiting(seeds).request.options![0]!.value))
    expectTurnEnd(mill.commitSelectionChoice(0, { crops: [grain] }))
    expect(farmer(mill).fields[0]!.stacks).toEqual([{ kind: 'grain', remaining: 3 }])

    const declined = game()
    expectTurnEnd(skip(declined, sow(declined, grain)))
    expect(farmer(declined).fruitTrees).toEqual([])

    expectTurnEnd(sow(game((_state, player) => { player.minorPlayed = []; player.minorHand = [CARD_ID] }), grain))
  })
})
