import { afterEach, describe, expect, it } from 'vitest'
import type { PlayerState } from '../../shared/contract/types'
import { irrigationVariants } from './_helpers/irrigation-fixtures'
import {
  at, canPlayFromHand, changedGoods, cutTrees, disposeIrrigationSessions, expectOffer, farmer, irrigationGame, restored, tree,
} from './_helpers/irrigation-card-session'
import { accept, endRound, field, ok, skip, waiting } from './_helpers/single-card-session'

const CARD_ID = 'W115_ReclaimedOrchard'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W115 Reclaimed Orchard: %s', (_name, options) => {
  const orchard = (configure: (player: PlayerState) => void = () => {}) => irrigationGame((_state, player) => {
    player.minorPlayed = [CARD_ID]
    player.fruitTrees = [tree(0, 2, 4), tree(0, 3, 4), tree(1, 3, 2)]
    player.resources.clay = 2
    configure(player)
  }, options)
  const fields = (session: ReturnType<typeof orchard>) => farmer(session).fields.map(({ row, col }) => at(row, col))

  it('positive: pays 1 clay to plow in the space of the tree, and nowhere else', () => {
    const session = orchard()
    const gained = changedGoods(session)
    const offered = cutTrees(session, [at(0, 2)])
    expectOffer(offered, CARD_ID)
    const copy = restored(session)
    for (const entry of [session, copy]) {
      expect(waiting(accept(entry, entry.getState())).request).toMatchObject({ kind: 'farm-select', farm: { selectableTiles: [at(0, 2)] } })
      expect(ok(entry.commitSelectionChoice(0, { tile: at(0, 2) })).interaction.stateId).toBe('idle')
      expect(fields(entry)).toEqual([at(0, 2)])
    }
    expect(gained()).toEqual({ wood: 4, clay: -1 })
  })

  it('positive: lets the player choose between 2 level-4 trees', () => {
    const session = orchard()
    const choosing = accept(session, cutTrees(session, [at(0, 2), at(0, 3), at(1, 3)]))
    expect(waiting(choosing).request).toMatchObject({ farm: { selectableTiles: [at(0, 2), at(0, 3)] } })
    ok(session.commitSelectionChoice(0, { tile: at(0, 3) }))
    expect(fields(session)).toEqual([at(0, 3)])
  })

  it('positive: once in each round', () => {
    const session = orchard()
    accept(session, cutTrees(session, [at(0, 2)]))
    ok(session.commitSelectionChoice(0, { tile: at(0, 2) }))
    expect(cutTrees(session, [at(0, 3)]).interaction.stateId).toBe('idle')
    endRound(session)
    farmer(session).fruitTrees = [tree(0, 1, 4)]
    expectOffer(cutTrees(session, [at(0, 1)]), CARD_ID)
  })

  it('negative: nothing for a lower tree, without clay, away from the other fields or when declined', () => {
    for (const [session, tile] of [
      [orchard(), at(1, 3)],
      [orchard(player => { player.resources.clay = 0 }), at(0, 2)],
      [orchard(player => { player.fields = [field(2, 4)] }), at(0, 2)],
    ] as const) {
      expect(cutTrees(session, [tile]).interaction.stateId).toBe('idle')
      expect(farmer(session).fields).toHaveLength(tile.row === 0 && farmer(session).resources.clay > 0 ? 1 : 0)
    }
    const declined = orchard()
    skip(declined, cutTrees(declined, [at(0, 2)]))
    expect(farmer(declined)).toMatchObject({ fields: [], resources: { clay: 2 } })
  })

  it('needs 5 canal tokens to be played', () => {
    const canals = ['H-1-4', 'V-0-4', 'H-0-4', 'H-1-3', 'V-1-4']
    const shop = (count: number) => irrigationGame((_state, player) => {
      player.minorHand = [CARD_ID, '__test_placeholder__']
      player.canals = canals.slice(0, count)
    }, options)
    expect([5, 4].map(count => canPlayFromHand(shop(count), CARD_ID))).toEqual([true, false])
  })
})
