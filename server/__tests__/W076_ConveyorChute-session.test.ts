import { afterEach, describe, expect, it } from 'vitest'
import type { GameState, PlayerState, Resource } from '../../shared/contract/types'
import type { SessionResponse } from '../game/authoritative-session'
import { enterHarvestRound, irrigationVariants, ownMill, space } from './_helpers/irrigation-fixtures'
import {
  at, disposeIrrigationSessions, expectOffer, expectSameAfterUndoAndRestore, expectTurnEnd, farmer, follow, irrigationGame,
} from './_helpers/irrigation-card-session'
import { accept, occupy, ok, skip, stock, waiting } from './_helpers/single-card-session'

const CARD_ID = 'W076_ConveyorChute'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W076 Conveyor Chute: %s', (_name, options) => {
  const chute = (configure: (state: GameState, player: PlayerState) => void = () => {}) => irrigationGame((state, player) => {
    player.minorPlayed = [CARD_ID]
    for (const entry of state.actionSpaces) for (const key of Object.keys(entry.gainPerRound)) entry.resources[key as keyof Resource] = 0
    stock(state, 'clay-pit', { clay: 1 })
    stock(state, 'forest', { wood: 3 })
    stock(state, 'reed-bank', { reed: 1 })
    occupy(state, 1, 'reed-bank')
    ownMill(state, 1, 'Pug', 'clay-pit')
    configure(state, player)
  }, options)
  const places = (response: SessionResponse) => waiting(response).request.options?.map(({ value }) => value)

  it('positive: places another person on an unoccupied accumulation space with goods', () => {
    const session = chute(state => stock(state, 'fishing', { food: 1 }))
    expectSameAfterUndoAndRestore(session, () => session.takeAction(0, 'clay-pit'), (entry, offered) => {
      expectOffer(offered, CARD_ID)
      const placing = accept(entry, offered)
      expect(places(placing)?.toSorted()).toEqual(['fishing', 'forest'])
      expectTurnEnd(entry.resolveChoice(0, 'forest'))
      expect(farmer(entry).resources).toMatchObject({ clay: 1, wood: 3 })
      expect(space(entry.state, 'forest').takenBy).toHaveLength(1)
    })
  })

  it('negative: once in a round, and declining does not use it up', () => {
    const used = chute((state, player) => { player.cardStates[CARD_ID] = { extraData: { usedRound: state.round } } })
    expectTurnEnd(ok(used.takeAction(0, 'clay-pit')))
    const declined = chute()
    expectTurnEnd(skip(declined, ok(declined.takeAction(0, 'clay-pit'))))
    expect(farmer(declined).cardStates[CARD_ID]?.extraData?.usedRound).toBeUndefined()
  })

  it('negative: no offer after a space without a mill, without a person or without an open space', () => {
    expectTurnEnd(ok(chute().takeAction(0, 'forest')))
    expectTurnEnd(ok(chute((state, player) => { space(state, 'lessons').takenBy = [{ playerId: player.id, workerId: player.workers[1]!.id }] }).takeAction(0, 'clay-pit')))
    expectTurnEnd(ok(chute(state => { stock(state, 'forest', { wood: 0 }) }).takeAction(0, 'clay-pit')))
  })

  it('negative: a Guest that waits for the last turn is no person to place', () => {
    const waitingGuest = (people: number) => chute((state, player) => {
      state.round = 7
      player.occupationPlayed = ['CFL040_Anatomist']
      player.cardStates.CFL040_Anatomist = { extraData: { guestRound7: 7 } }
      space(state, 'lessons').takenBy = [{ playerId: player.id, workerId: player.workers[1]!.id }].slice(people - 1)
    })
    expectTurnEnd(ok(waitingGuest(1).takeAction(0, 'clay-pit')))
    expectOffer(ok(waitingGuest(2).takeAction(0, 'clay-pit')), CARD_ID)
  })

  it('negative: no offer for a mill space used after the work phase', () => {
    const session = chute((state, player) => {
      player.minorPlayed.push('D018_SteamPlow')
      player.resources.wood = 2
      ownMill(state, 1, 'Furrow', 'farmland', { tile: at(1, 4) })
      enterHarvestRound(state, 1)
    })
    const plowing = ok(session.performRoundEnd())
    expectOffer(plowing, 'D018_SteamPlow')
    follow(session, accept(session, plowing), 'actions.plow.name')
    const next = ok(session.commitSelectionChoice(0, { tile: at(0, 4) }))
    expect(farmer(session).fields).toHaveLength(1)
    expect(next).toMatchObject({ interaction: { stateId: 'idle' }, state: { round: 2, roundPhase: 'work' } })
    expect(space(session.state, 'forest').takenBy).toEqual([])
  })
})
