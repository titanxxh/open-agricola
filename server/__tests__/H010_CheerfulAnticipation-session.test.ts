import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playImprovement } from './_helpers/card-play-lifecycle'
import { endRound, offers, ok } from './_helpers/single-card-session'
import { familySize, inactiveWorkersInSupply, newbornCount, setActiveWorkerCount } from '../../shared/domain/player'
import { reserveSupplyWorker } from '../../shared/domain/supply-workers'

const id = 'H010_CheerfulAnticipation'

it('holds a person from the supply, out of reach of family growth', () => {
  const session = mixedSession(5, (_, p) => {
    p.minorHand = [id]
    setActiveWorkerCount(p, 4)
  })
  const p = ok(playImprovement(session, id)).state.players[0]!
  expect(familySize(p)).toBe(4)
  expect(inactiveWorkersInSupply(p)).toHaveLength(0)
  expect(p.workers[4]!.supplyUse).toMatchObject({ sourceCard: id, status: 'reserved' })
})

it('needs a person in the supply', () => {
  const session = mixedSession(5, (_, p) => {
    p.minorHand = [id]
    setActiveWorkerCount(p, 5)
  })
  const r = session.takeAction(0, 'major-improvement')
  expect(offers(r).some(offer => offer.value === id)).toBe(false)
  expect(r.state.players[0]!.minorPlayed).toEqual([])
})

it.each([[7, 3, 3, 1], [7, 2, 2, 0], [5, 3, 2, 0]])('ending round %i with %i rooms leaves a family of %i, %i newborn', (round, rooms, family, fed) => {
  const session = mixedSession(round, (_, p) => {
    p.minorPlayed = [id]
    if (rooms === 3) { p.roomTiles.push({ row: 0, col: 0 }); p.rooms = 3 }
    p.resources.food = 10
    reserveSupplyWorker(p, id)
  })
  const p = endRound(session).state.players[0]!
  expect(familySize(p)).toBe(family)
  if (round === 7) expect(p.resources.food).toBe(10 - 4 - fed)
  expect(newbornCount(p)).toBe(0)
  expect(!!p.workers[2]!.supplyUse).toBe(family === 2)
})
