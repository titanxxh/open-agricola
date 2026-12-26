import { expect, it } from 'vitest'
import { inactiveWorkersInSupply, markAllWorkersUsed, setActiveWorkerCount } from '../../shared/domain/player'
import { reserveSupplyWorker } from '../../shared/domain/supply-workers'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playOccupation } from './_helpers/card-play-lifecycle'
import { goodsOf, offers, ok } from './_helpers/single-card-session'
import { autoAdvanceRoundEnd } from './_helpers/round-end'

const id = 'F127_LadyInWaiting'

it.each([[4, 2], [5, 3]])('played in round %i leaves %i people in the supply', (round, supply) => {
  const session = mixedSession(round, (_, player) => { player.occupationHand = [id] }, 3)
  const player = playOccupation(session, id).state.players[0]!
  expect(player.occupationPlayed).toContain(id)
  expect(inactiveWorkersInSupply(player)).toHaveLength(supply)
})

it.each([[4, false], [5, true]])('without people in the supply it can be played in round %i: %s', (round, playable) => {
  const session = mixedSession(round, (_, player) => {
    player.occupationHand = [id, 'A119_FirewoodCollector']
    setActiveWorkerCount(player, 5)
  }, 3)
  const response = ok(session.takeAction(0, 'lessons-3'))
  const option = offers(response).find(({ value }) => value === id)
  expect(option !== undefined && option.disabled !== true).toBe(playable)
})

const wait = (round: number, food: number) => mixedSession(round, (state, player) => {
  player.occupationPlayed = [id]
  reserveSupplyWorker(player, id)
  for (const actor of state.players) {
    actor.resources.food = 20
    markAllWorkersUsed(state, actor)
  }
  player.resources.food = food
}, 3)

it.each([['pays', 12], ['declines', 12], ['cannot pay', 5]])('at the start of round 12 the owner %s', (mode, food) => {
  const session = wait(11, food)
  let asked = 0
  const advance = () => autoAdvanceRoundEnd(session, { onChoice: interaction => {
    asked++
    const option = interaction.request.options!.find(({ value }) => (value === '__skip__') === (mode !== 'pays'))!
    return session.resolveChoice(interaction.playerIndex, option.value)
  } })
  const joined = advance()
  const player = joined.state.players[0]!
  const lady = player.workers[2]!
  expect(joined.state.round).toBe(12)
  expect(player.rooms).toBe(2)
  expect(asked).toBe(mode === 'cannot pay' ? 0 : 1)
  if (mode === 'pays') {
    expect(goodsOf(joined).food).toBe(food - 4 - 2)
    expect(lady).toMatchObject({ isActive: true, isNewborn: false })
    expect(lady.supplyUse).toBeUndefined()
    return
  }
  expect(lady.isActive).toBe(false)
  session.withCtx(() => { for (const actor of session.state.players) {
    actor.resources.food = 20
    markAllWorkersUsed(session.state, actor)
  } })
  const later = advance().state
  expect(later.round).toBe(13)
  expect(later.players[0]!.workers[2]).toMatchObject({ isActive: false, supplyUse: { sourceCard: id, status: 'reserved' } })
  expect(inactiveWorkersInSupply(later.players[0]!)).toHaveLength(2)
  expect(asked).toBe(mode === 'cannot pay' ? 0 : 1)
})
