import { afterEach, describe, expect, it } from 'vitest'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { enterHarvestRound, irrigationVariants, space } from './_helpers/irrigation-fixtures'
import {
  at, disposeIrrigationSessions, farmer, follow, irrigationGame, offeredTiles, pickTiles, restored, workOn,
} from './_helpers/irrigation-card-session'
import { ok, pick, skip } from './_helpers/single-card-session'

const CARD_ID = 'W048_MonasteryOrchard'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W048 Monastery Orchard: %s', (_name, options) => {
  const abbey = (spaces: string[] = ['fruit-seeds', 'irrigation'], configure: (state: GameState, player: PlayerState) => void = () => {}) =>
    irrigationGame((state, player) => {
      player.minorPlayed = [CARD_ID]
      player.resources.fruit = 2
      enterHarvestRound(state, 2)
      workOn(state, 0, ...spaces)
      configure(state, player)
    }, options)

  it('positive: plants fruit trees at the end of the work phase, without a person on Fruit Utilization', () => {
    const session = abbey()
    const offered = ok(session.performRoundEnd())
    expect(offered.state).toMatchObject({ round: 2 })
    expect(JSON.stringify(offered.interaction)).toContain(CARD_ID)
    const copy = restored(session)
    for (const entry of [session, copy]) {
      const choosing = follow(entry, entry.getState(), 'plant-fruit-trees')
      expect(offeredTiles(choosing)).toContainEqual(at(0, 4))
      pickTiles(entry, [at(0, 4)])
      expect(farmer(entry)).toMatchObject({ fruitTrees: [{ row: 0, col: 4, wood: 1 }], resources: { fruit: 1 } })
      expect(entry.state.actionSpaces.find(({ id }) => id === 'fruit-utilization')?.takenBy ?? []).toEqual([])
    }
  })

  it('positive: presses fruit with a fireplace, although another player uses Fruit Utilization', () => {
    const session = abbey(undefined, (state, player) => {
      player.improvements = ['Major_Fireplace1']
      space(state, 'fruit-utilization').takenBy = [{ playerId: state.players[1]!.id, workerId: state.players[1]!.workers[0]!.id }]
    })
    pick(session, follow(session, session.performRoundEnd(), 'press-fruit'), { gained: { cider: 2 } })
    expect(farmer(session).resources).toMatchObject({ fruit: 0, cider: 3 })
  })

  it('negative: nothing when declined', () => {
    const session = abbey()
    const next = skip(session, session.performRoundEnd())
    expect(next.state).toMatchObject({ round: 3, roundPhase: 'work' })
    expect(farmer(session)).toMatchObject({ fruitTrees: [], resources: { fruit: 2 } })
  })

  it.each<[string, string[], (state: GameState, player: PlayerState) => void]>([
    ['only Fruit Seeds', ['fruit-seeds'], () => {}],
    ['only Irrigation', ['irrigation'], () => {}],
    ['a space of another player', ['fruit-seeds'], state => workOn(state, 1, 'irrigation')],
    ['no fruit', ['fruit-seeds', 'irrigation'], (_state, player) => { player.resources.fruit = 0 }],
  ])('negative: no offer with %s', (_case, spaces, configure) => {
    const next = ok(abbey(spaces, configure).performRoundEnd())
    expect(next.interaction.stateId).toBe('idle')
    expect(next.state.round).toBe(3)
  })
})
