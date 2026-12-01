import { afterEach, describe, expect, it } from 'vitest'
import type { GameState } from '../../shared/contract/types'
import { scheduleNextHarvestSkip } from '../../shared/cards/helpers/harvest-skip'
import { setActiveWorkerCount } from '../../shared/domain/player'
import type { GameSession } from '../game/authoritative-session'
import { playImprovement } from './_helpers/card-play-lifecycle'
import { confirmTurns } from './_helpers/classic-fl'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { assertRejectedUnchanged } from './_helpers/session-assertions'
import { createWorkSession } from './_helpers/session-fixtures'

const CARD_ID = 'CFL017_BobbinTable'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const game = (configure: (state: GameState) => void) => {
  const session = createWorkSession({ seed: 17, configure(state) {
    state.round = 3
    configure(state)
  } })
  sessions.push(session)
  return session
}

describe('Bobbin Table', () => {
  it('opens occupied spaces after the owner uses the table and leaves an emptied Forest closed', () => {
    const session = game(state => {
      const owner = state.players[0]!
      owner.minorHand = [CARD_ID]
      owner.resources.wood = 1
      setActiveWorkerCount(owner, 3)
      const opponent = state.players[1]!
      const forest = state.actionSpaces.find(space => space.id === 'forest')!
      forest.resources.wood = 0
      forest.takenBy.push({ playerId: opponent.id, workerId: '1' })
      const seeds = state.actionSpaces.find(space => space.id === 'grain-seeds')!
      seeds.takenBy.push({ playerId: opponent.id, workerId: '2' })
    })
    expect(session.state.actionSpaces.some(space => space.id === CARD_ID)).toBe(false)

    const bought = confirmTurns(session, playImprovement(session, CARD_ID, 'meeting-place'))
    expect(bought.interaction.stateId).toBe('idle')
    expect(bought.state.players[0]!.minorPlayed).toContain(CARD_ID)
    expect(bought.state.players[0]!.resources.wood).toBe(0)
    expect(bought.state.actionSpaces.filter(space => space.id === CARD_ID)).toHaveLength(1)
    expect(session.getActionAvailability(0)).toMatchObject({ [CARD_ID]: true, 'grain-seeds': false, forest: false })
    assertRejectedUnchanged(session, () => session.takeAction(0, 'grain-seeds'))

    const activated = confirmTurns(session, session.takeAction(0, CARD_ID))
    expect(activated.state.players[0]!.cardStates[CARD_ID]?.extraData?.untilHarvest).toBe(4)
    expect(activated.state.actionSpaces.find(space => space.id === CARD_ID)?.takenBy).toEqual([
      { playerId: 'p1', workerId: '2' },
    ])
    expect(session.getActionAvailability(0)).toMatchObject({ 'grain-seeds': true, forest: false })
    assertRejectedUnchanged(session, () => session.takeAction(0, 'forest'))

    const placed = session.takeAction(0, 'grain-seeds')
    expect(placed.ok, placed.error).toBe(true)
    expect(placed.state.players[0]!.resources.grain).toBe(1)
    expect(placed.state.actionSpaces.find(space => space.id === 'grain-seeds')?.takenBy).toEqual([
      { playerId: 'p2', workerId: '2' }, { playerId: 'p1', workerId: '3' },
    ])
    expect(placed.state.log).toContainEqual(expect.objectContaining({
      key: 'log.placeFarmer', playerId: 'p1', params: expect.objectContaining({ action: 'actions.grain-seeds.name' }),
    }))
    expect(placed.scores[0]!.categories).toContainEqual(expect.objectContaining({ key: 'grains', quantity: 1 }))
  })

  it('rejects an opponent attempting to enter the unoccupied table', () => {
    const session = game(state => {
      state.players[0]!.minorPlayed = [CARD_ID]
      state.currentPlayerIndex = 1
    })
    expect(session.getActionAvailability(1)[CARD_ID]).toBe(false)
    assertRejectedUnchanged(session, () => session.takeAction(1, CARD_ID))
  })

  it('keeps access across a non-harvest round and expires it at the round 4 harvest', () => {
    const session = game(state => {
      state.players[0]!.minorPlayed = [CARD_ID]
      state.players[0]!.startPlayer = false
      state.players[1]!.startPlayer = true
      for (const player of state.players) player.resources.food = 12
    })
    const take = (seat: number, id: string) => confirmTurns(session, session.takeAction(seat, id))
    take(0, CARD_ID)
    take(1, 'grain-seeds')
    take(0, 'day-laborer')
    const roundFour = autoAdvanceRoundEnd(session, { initialResponse: take(1, 'forest') })
    expect(roundFour.state.round).toBe(4)
    expect(roundFour.state.players[0]!.cardStates[CARD_ID]?.extraData?.untilHarvest).toBe(4)

    take(1, 'grain-seeds')
    expect(session.getActionAvailability(0)['grain-seeds']).toBe(true)
    take(0, CARD_ID)
    take(1, 'day-laborer')
    const roundFive = autoAdvanceRoundEnd(session, { initialResponse: take(0, 'grain-seeds') })
    expect(roundFive.state.round).toBe(5)
    expect(roundFive.state.events).toContainEqual(expect.objectContaining({ round: 4, type: 'harvest.started' }))

    take(1, 'grain-seeds')
    expect(session.getActionAvailability(0)['grain-seeds']).toBe(false)
    assertRejectedUnchanged(session, () => session.takeAction(0, 'grain-seeds'))
  })

  it.each(['C108_Layabout', 'CFL027_TrappistBeer'])('expires even when %s skips the harvest for the owner', skipCard => {
    const session = game(state => {
      state.round = 4
      const owner = state.players[0]!
      owner.startPlayer = false
      state.players[1]!.startPlayer = true
      owner.minorPlayed = [CARD_ID]
      if (skipCard === 'C108_Layabout') {
        owner.occupationPlayed = [skipCard]
        scheduleNextHarvestSkip(owner, skipCard)
      } else {
        owner.minorPlayed.push(skipCard)
        owner.resources.grain = 1
      }
      for (const player of state.players) player.resources.food = 10
    })
    const take = (seat: number, id: string) => confirmTurns(session, session.takeAction(seat, id))
    take(0, CARD_ID)
    take(1, 'grain-seeds')
    expect(session.getActionAvailability(0)['grain-seeds']).toBe(true)
    take(0, 'reed-bank')
    const roundFive = autoAdvanceRoundEnd(session, { initialResponse: take(1, 'forest'),
      onChoice: (interaction, current) => {
        if (interaction.sourceCard !== 'CFL027_TrappistBeer' || interaction.request.kind !== 'choice') return
        const accept = interaction.request.options.find(option => option.value !== '__skip__')!
        return current.resolveChoice(0, accept.value)
      },
    })
    expect(roundFive.state.round).toBe(5)
    expect(roundFive.state.players[0]!.resources.food).toBe(10)
    expect(roundFive.state.players[1]!.resources.food).toBe(6)
    if (skipCard === 'CFL027_TrappistBeer') expect(roundFive.state.players[0]!.resources.grain).toBe(0)

    take(1, 'grain-seeds')
    expect(session.getActionAvailability(0)['grain-seeds']).toBe(false)
    assertRejectedUnchanged(session, () => session.takeAction(0, 'grain-seeds'))
  })
})
