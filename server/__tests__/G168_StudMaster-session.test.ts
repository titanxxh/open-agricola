import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playOccupation } from './_helpers/card-play-lifecycle'
import { buildHostedCardAnimalZoneId } from '../../shared/domain/animal-zones'
import { goodsOf, ok } from './_helpers/single-card-session'

const id = 'G168_StudMaster'

it.each(['none', 'mixed', 'host', 'borrower'])('occupation with %s', mode => {
  const session = mixedSession(6, (_, p, q) => {
    p.occupationHand = [id]
    if (mode === 'mixed') {
      p.minorPlayed = ['H012_AnimalYard']
      p.cardStates.H012_AnimalYard = { extraData: { animalCounts: { sheep: 1 } } }
      Object.assign(p.resources, { sheep: 1, boar: 2 })
    }
    if (mode === 'host' || mode === 'borrower') {
      const [owner, guest] = mode === 'host' ? [p, q] : [q, p]
      const card = 'M033_NightPasture'
      owner!.minorPlayed = [card]
      guest!.resources.cattle = 1
      owner!.cardStates[card] = { extraData: { animalCountsByZone: {
        [buildHostedCardAnimalZoneId(card, owner!.id, guest!.id)]: { animalCounts: { cattle: 1 }, animalOwnerPlayerId: guest!.id },
      } } }
    }
  })
  const r = playOccupation(session, id)
  ok(r)
  expect(r.state.players[0]!.occupationPlayed).toContain(id)
  expect(goodsOf(r)).toMatchObject({
    sheep: mode === 'mixed' ? 2 : 0, boar: mode === 'mixed' ? 3 : 0, cattle: mode === 'borrower' ? 2 : 0,
  })
  expect(goodsOf(r, 1).cattle).toBe(Number(mode === 'host'))
})
