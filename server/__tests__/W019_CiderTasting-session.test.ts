import { afterEach, describe, expect, it } from 'vitest'
import type { PlayerState } from '../../shared/contract/types'
import { bonusScore } from './_helpers/card-play-lifecycle'
import { enterHarvestRound, irrigationVariants } from './_helpers/irrigation-fixtures'
import {
  canPlayFromHand, disposeIrrigationSessions, expectOffer, farmer, irrigationGame, restored, tree,
} from './_helpers/irrigation-card-session'
import { accept, ok, skip } from './_helpers/single-card-session'

const CARD_ID = 'W019_CiderTasting'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W019 Cider Tasting: %s', (_name, options) => {
  const cellar = (cider: number, configure: (player: PlayerState) => void = () => {}) => irrigationGame((state, player) => {
    player.minorPlayed = [CARD_ID]
    player.resources.cider = cider
    configure(player)
    enterHarvestRound(state, 2)
  }, options)

  it('positive: exchanges exactly 1 cider for 1 point at the start of each work phase', () => {
    const session = cellar(3)
    expectOffer(ok(session.performRoundEnd()), CARD_ID)
    const copy = restored(session)
    for (const entry of [session, copy]) {
      const working = accept(entry, entry.getState())
      expect(working.interaction.stateId).toBe('idle')
      expect(working.state).toMatchObject({ round: 3, roundPhase: 'work' })
      expect([farmer(entry).resources.cider, bonusScore(working, CARD_ID)]).toEqual([2, 1])
    }
    enterHarvestRound(session.state, 5)
    session.loadState(session.state)
    expect(bonusScore(accept(session, session.performRoundEnd()), CARD_ID)).toBe(2)
    expect(farmer(session).resources.cider).toBe(1)
  })

  it('negative: nothing when declined, without cider or in the hand', () => {
    const declined = cellar(1)
    const working = skip(declined, declined.performRoundEnd())
    expect([farmer(declined).resources.cider, bonusScore(working, CARD_ID)]).toEqual([1, 0])
    for (const session of [cellar(0), cellar(1, player => { player.minorPlayed = []; player.minorHand = [CARD_ID] })]) {
      expect(ok(session.performRoundEnd()).interaction.stateId).toBe('idle')
    }
  })

  it('needs 1 fruit tree to be played', () => {
    const shop = (trees: number) => irrigationGame((_state, player) => {
      player.minorHand = [CARD_ID, '__test_placeholder__']
      player.fruitTrees = [tree(0, 2)].slice(0, trees)
    }, options)
    expect([1, 0].map(count => canPlayFromHand(shop(count), CARD_ID))).toEqual([true, false])
  })
})
