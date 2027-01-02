import { afterEach, describe, expect, it } from 'vitest'
import { countCanalsLeftInSupply, getCanalEdgesInReach } from '../../shared/domain/canals'
import { markAllWorkersUsed } from '../../shared/domain/player'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { prepareCanalInterruption, usePenultimateCanal } from './_helpers/interrupt-canal-payment'
import { irrigationVariants, playFromHand } from './_helpers/irrigation-fixtures'
import {
  canPlayFromHand, disposeIrrigationSessions, expectSameAfterUndoAndRestore, expectTurnEnd,
  farmer, irrigationGame, restored, startNextRound,
} from './_helpers/irrigation-card-session'
import { resolveSkipChoice } from './_helpers/trigger-select'
import { accept, offers, ok, scheduled, skip, waiting } from './_helpers/single-card-session'

const PLAN = 'W058_IrrigationPlan'
const PALING = 'W079_RiverPaling'
afterEach(disposeIrrigationSessions)

const nextRound = (session: GameSession) => {
  for (const player of session.state.players) markAllWorkersUsed(session.state, player)
  session.loadState(session.state)
  return startNextRound(session)
}

const freeBuild = (session: GameSession, response: SessionResponse) => {
  const selection = waiting(accept(session, response))
  expect(selection.playerIndex).toBe(0)
  expect(selection.request).toMatchObject({ kind: 'farm-select', farm: { farmType: 'canal', maxSelections: 1 } })
}

describe.each(irrigationVariants)('future canals: %s', (_name, options) => {
  const shop = (id: string, { round = 2, food = 5, occupations = 3, left = 60, full = false } = {}) =>
    irrigationGame((state, player) => {
      state.round = round
      player.minorHand = [id, '__test_placeholder__']
      player.resources.food = food
      player.occupationPlayed = ['A090_PlowDriver', 'A091_ShiftingCultivator', 'A092_AdoptiveParents'].slice(0, occupations)
      const other = state.players[1]!
      other.resources.wood = 4
      player.canals = getCanalEdgesInReach(player, 40).slice(0, full ? undefined : Math.floor((60 - left) / 2))
      other.canals = getCanalEdgesInReach(other, 40).slice(0, full ? 0 : 60 - left - player.canals.length)
    }, options)

  it('W058 pays for consecutive rounds, restores the choice and undoes both the cost and the reservations', () => {
    const session = shop(PLAN, { food: 3 })
    expectSameAfterUndoAndRestore(session, () => playFromHand(session, PLAN), (entry, offered) => {
      expect(offers(offered).map(option => option.paid?.food)).toEqual([1, 2, 3, undefined])
      const response = ok(entry.resolveChoice(0, offers(offered)[1]!.value))
      expectTurnEnd(response)
      expect(farmer(entry).resources.food).toBe(1)
      expect(scheduled(response, PLAN)).toEqual([[3, { canal: 1 }], [4, { canal: 1 }]])
      expect(countCanalsLeftInSupply(entry.state)).toBe(58)
    })
    expect(countCanalsLeftInSupply(session.state)).toBe(60)
  })

  it('W058 offers only remaining pieces and rounds and lets the owner pay nothing', () => {
    const session = shop(PLAN, { left: 2 })
    const offered = playFromHand(session, PLAN)
    expect(offers(offered)).toHaveLength(3)
    expectTurnEnd(skip(session, offered))
    expect(farmer(session).resources.food).toBe(5)
    expect(session.state.futureMeeples).toEqual([])
    expect(offers(playFromHand(shop(PLAN, { round: 7, food: 10 }), PLAN))).toHaveLength(8)
    expect(canPlayFromHand(shop(PLAN, { round: 8 }), PLAN)).toBe(false)
    for (const setup of [{ food: 0 }, { left: 0 }]) {
      const empty = shop(PLAN, setup)
      expectTurnEnd(playFromHand(empty, PLAN))
      expect(empty.state.futureMeeples).toEqual([])
    }
  })

  it('W058 rejects an outdated price after another action consumes a canal and still offers one', () => {
    const session = shop(PLAN, { food: 2, left: 2 })
    prepareCanalInterruption(session)
    const plan = playFromHand(session, PLAN)
    const two = offers(plan).find(option => option.paid?.food === 2)!
    const refreshed = usePenultimateCanal(session)
    const enabled = waiting(refreshed).request.options?.filter(option => !option.disabled)
    expect(enabled?.map(option => option.effectPreview?.resourcesPaid?.food)).toEqual([1, undefined])
    expect(session.resolveChoice(0, two.value).ok).toBe(false)
    expect(farmer(session).resources.food).toBe(2)
    expect(session.state.futureMeeples).toEqual([])
    const one = offers(refreshed).find(option => option.paid?.food === 1)!
    const done = ok(session.resolveChoice(0, one.value))
    expectTurnEnd(done)
    expect(scheduled(done, PLAN)).toEqual([[3, { canal: 1 }]])
    expect(farmer(session).resources.food).toBe(1)
    expect(countCanalsLeftInSupply(session.state)).toBe(0)
  })

  it('W079 pays once for the next odd rounds and reserves the last three pieces against both players', () => {
    const session = shop(PALING, { left: 3 })
    const response = playFromHand(session, PALING)
    expectTurnEnd(response)
    expect(scheduled(response, PALING)).toEqual([[3, { canal: 1 }], [5, { canal: 1 }], [7, { canal: 1 }]])
    expect(farmer(session).resources.food).toBe(4)
    expect(countCanalsLeftInSupply(session.state)).toBe(0)
    ok(session.resolveChoice(0, 'confirm'))
    expect(session.takeAction(1, 'irrigation').ok).toBe(false)
    const offered = nextRound(session)
    freeBuild(session, offered)
    const copy = restored(session)
    const owner = farmer(copy)
    const [edge, second] = getCanalEdgesInReach(owner, 1)
    expect(copy.commitSelectionChoice(0, { edges: [edge!, second!] }).ok).toBe(false)
    expect(countCanalsLeftInSupply(copy.state)).toBe(0)
    const built = ok(copy.commitSelectionChoice(0, { edges: [edge!] }))
    expect(farmer(copy).canals).toHaveLength(29)
    expect(farmer(copy).resources).toMatchObject({ wood: 0, food: 4 })
    expect(scheduled(built, PALING)).toEqual([[5, { canal: 1 }], [7, { canal: 1 }]])
    expect(countCanalsLeftInSupply(copy.state)).toBe(0)
    expect(built.state.events.filter(event => event.type === 'farm.canalsBuilt' && event.sourceCardId === PALING)).toHaveLength(1)
  })

  it('W079 requires three occupations, food and a piece for every remaining target', () => {
    for (const setup of [{ occupations: 2 }, { left: 2 }, { food: 0 }, { round: 13 }]) {
      expect(canPlayFromHand(shop(PALING, setup), PALING)).toBe(false)
    }
    expect(scheduled(playFromHand(shop(PALING, { round: 9 }), PALING), PALING)).toEqual([[11, { canal: 1 }], [13, { canal: 1 }]])
  })

  it('W058 returns a declined canal to supply and leaves later canals reserved', () => {
    const session = shop(PLAN, { left: 2 })
    const plan = playFromHand(session, PLAN)
    expectTurnEnd(session.resolveChoice(0, offers(plan)[1]!.value))
    expect(countCanalsLeftInSupply(session.state)).toBe(0)
    const due = nextRound(session)
    expect(waiting(due).request).toMatchObject({ kind: 'select-trigger' })
    const declined = ok(resolveSkipChoice(session, due))
    expect(scheduled(declined, PLAN)).toEqual([[4, { canal: 1 }]])
    expect(countCanalsLeftInSupply(session.state)).toBe(1)
  })

  it('restores two different due cards and undoes a build with its own reservation only', () => {
    const session = shop(PLAN, { left: 2 })
    const [owner] = session.state.players
    owner!.minorPlayed = [PALING]
    session.state.futureMeeples.push({ id: 'odd', playerId: owner!.id, cardId: PALING, round: 3, actionId: null, resources: { canal: 1 } })
    session.loadState(session.state)
    expectTurnEnd(accept(session, playFromHand(session, PLAN)))
    expect(countCanalsLeftInSupply(session.state)).toBe(0)
    const due = nextRound(session)
    const buildPlan = (entry: GameSession, response: SessionResponse) => {
      const current = waiting(response)
      const offer = current.request.options?.find(option => option.sourceCard === PLAN)
      const selection = current.request.kind === 'farm-select' ? current : waiting(ok(entry.resolveChoice(0, offer!.value)))
      expect(selection.request).toMatchObject({ kind: 'farm-select', farm: { farmType: 'canal', maxSelections: 1 } })
      const edges = getCanalEdgesInReach(farmer(entry), 1).slice(0, 1)
      return ok(entry.commitSelectionChoice(0, { edges }))
    }
    const built = buildPlan(session, due)
    expect(scheduled(built, PLAN)).toEqual([[3, { canal: 0 }]])
    expect(built.state.events.find(event => event.type === 'futureMeeple.queued' && event.cardId === PLAN))
      .toMatchObject({ entries: [{ round: 3, resources: { canal: 1 } }] })
    expect(scheduled(built, PALING)).toEqual([[3, { canal: 1 }]])
    expect(countCanalsLeftInSupply(session.state)).toBe(0)
    const undone = ok(session.undoStep(0))
    expect(scheduled(undone, PLAN)).toEqual([[3, { canal: 1 }]])
    expect(farmer(session).canals).toHaveLength(29)
    const copy = restored(session)
    expect(copy.getState().interaction).toEqual(undone.interaction)
    const rebuilt = buildPlan(copy, copy.getState())
    freeBuild(copy, rebuilt)
    const last = getCanalEdgesInReach(farmer(copy), 1).slice(0, 1)
    const done = ok(copy.commitSelectionChoice(0, { edges: last }))
    expect(done.state.futureMeeples).toEqual([])
    expect(farmer(copy).canals).toHaveLength(31)
    expect(countCanalsLeftInSupply(copy.state)).toBe(0)
  })

  it('resumes an ordinary pending canal build from a save with only older scheduled goods', () => {
    const session = irrigationGame((state, player) => {
      player.resources.wood = 2
      state.futureMeeples.push({ id: 'legacy', playerId: player.id, cardId: 'Major_Well', round: 2, actionId: null, resources: { food: 1 } })
    }, options)
    const pending = ok(session.takeAction(0, 'irrigation'))
    const copy = restored(session)
    expect(copy.getState().interaction).toEqual(pending.interaction)
    expectTurnEnd(copy.commitSelectionChoice(0, { edges: ['H-1-4'] }))
    const reconnected = restored(copy)
    expect(countCanalsLeftInSupply(reconnected.state)).toBe(59)
    expect(nextRound(reconnected).state.players[0]!.resources).toMatchObject({ food: 21, wood: 1, clay: 1 })
    expect(reconnected.state.futureMeeples).toEqual([])
  })

  it('W079 returns an unbuildable canal without prompting or crediting goods', () => {
    const session = shop(PALING, { full: true })
    expectTurnEnd(playFromHand(session, PALING))
    const left = countCanalsLeftInSupply(session.state)
    const due = nextRound(session)
    expect(due.interaction.stateId).toBe('idle')
    expect(scheduled(due, PALING)).toEqual([[5, { canal: 1 }], [7, { canal: 1 }]])
    expect(countCanalsLeftInSupply(session.state)).toBe(left + 1)
    expect(farmer(session).resources).not.toHaveProperty('canal')
  })
})
