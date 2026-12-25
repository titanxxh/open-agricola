import { setWorkersAtHome, markAllWorkersUsed } from '../../shared/domain/player'
import { flOptions } from './_helpers/classic-fl'
import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { bonusScore, playOccupation } from './_helpers/card-play-lifecycle'
import { goodsOf, ok } from './_helpers/single-card-session'

const id = 'H168_Smallholder'

it('loans all three species', () => {
  const session = mixedSession(5, (_, p) => { p.occupationHand = [id] })
  expect(playOccupation(session, id).state.players[0]!.resources).toMatchObject({ sheep: 1, boar: 1, cattle: 1 })
})

it.each(['cooked', 'return cattle', 'keep', 'all'])('settles loan with %s', mode => {
  const session = mixedSession(14, (s, p) => {
    p.occupationPlayed = [id]
    p.minorPlayed = ['C011_WildlifeReserve']
    if (mode !== 'cooked') {
      const counts = { sheep: 1, boar: 1, cattle: 1 }
      Object.assign(p.resources, counts)
      p.cardStates.C011_WildlifeReserve = { extraData: { animalCounts: counts } }
    }
    for (const q of s.players) markAllWorkersUsed(s, q)
  })
  const r = autoAdvanceRoundEnd(session, { onChoice: i => {
    const opts = i.request.options ?? []
    expect(opts).toHaveLength(8)
    const value = opts[mode === 'return cattle' ? 4 : mode === 'all' ? 7 : 0]!.value
    return session.resolveChoice(i.playerIndex, value)
  } })
  const left = Number(mode === 'keep' || mode === 'return cattle')
  expect(r.state.gameOver).toBe(true)
  expect(goodsOf(r)).toMatchObject({ sheep: left, boar: left, cattle: Number(mode === 'keep') })
  expect(bonusScore(r, id)).toBe(mode === 'all' ? 0 : mode === 'return cattle' ? -2 : -3)
})

it('cooks the borrowed sheep and repays a replacement from Wildlife Reserve', () => {
  const reserve = 'C011_WildlifeReserve'
  const session = mixedSession(14, (s, p, q) => {
    p.occupationPlayed = [id]
    p.minorPlayed = [reserve]
    p.improvements = ['Major_Fireplace1']
    p.resources.sheep = 1
    p.houseAnimals = { '2-0': 'sheep' }
    setWorkersAtHome(s, p, 1)
    markAllWorkersUsed(s, q)
    s.actionSpaces.find(a => a.id === 'sheep-market')!.resources.sheep = 1
  })
  const option = flOptions(session.takeAnytimeAction(0, 'exchange')).find(o => o.effectPreview?.kind === 'resourceExchange'
    && o.effectPreview.resourcesPaid?.sheep === 1)
  expect(option).toBeDefined()
  const cooked = session.resolveChoice(0, 'bulk:' + option!.value.split(':')[1] + '=1')
  expect(goodsOf(cooked)).toMatchObject({ sheep: 0, food: 12 })
  const market = session.takeAction(0, 'sheep-market')
  expect(market.interaction).toMatchObject({ request: { kind: 'animal-reorg' } })
  const kept = session.resolveChoice(0, 'confirm', { zones: [{
    id: 'card:' + reserve, zoneType: 'card', cardId: reserve, animalType: null, animalCount: 1, animalCounts: { sheep: 1 },
  }] })
  ok(kept)
  expect(kept.state.players[0]!.cardStates[reserve]?.extraData?.animalCounts).toMatchObject({ sheep: 1 })
  const r = autoAdvanceRoundEnd(session, { initialResponse: kept, onChoice: i => {
    const opts = i.request.options ?? []
    expect(opts, i.promptKey).toHaveLength(2)
    return session.resolveChoice(i.playerIndex, opts[1]!.value)
  } })
  expect(r.state.gameOver).toBe(true)
  expect(goodsOf(r).sheep).toBe(0)
  expect(bonusScore(r, id)).toBe(-2)
})
