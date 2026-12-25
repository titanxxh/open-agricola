import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { resolveNonSkipChoice } from './_helpers/trigger-select'
import { playOccupation } from './_helpers/card-play-lifecycle'

const id = 'H167_CattleTrader'

it('immediately gains one sheep', () => {
  const session = mixedSession(6, (_, p) => { p.occupationHand = [id] })
  expect(playOccupation(session, id).state.players[0]!.resources.sheep).toBe(1)
})

it.each(['sheep', 'boar', 'empty', 'skip breeding'])('trades at end of feeding with %s', mode => {
  const session = mixedSession(4, (s, p) => {
    p.occupationPlayed = [id]
    if (mode === 'skip breeding') p.minorPlayed = ['E058_LunchtimeBeer']
    if (mode !== 'empty') {
      const animal = mode === 'boar' ? 'boar' : 'sheep'
      p.houseAnimals = { '2-0': animal }
      p.resources[animal] = 1
    }
    for (const q of s.players) markAllWorkersUsed(s, q)
  })
  let offers = 0
  const r = autoAdvanceRoundEnd(session, { onChoice: i => {
    if (i.sourceCard === id) {
      offers++
      expect(session.state.roundPhase).toBe('feeding')
    }
    return resolveNonSkipChoice(session, session.getState())
  } })
  const p = r.state.players[0]!
  expect(p.resources).toMatchObject({ sheep: Number(mode === 'skip breeding'), boar: Number(mode === 'sheep'), cattle: Number(mode === 'boar') })
  expect(offers).toBe(Number(mode === 'sheep' || mode === 'boar'))
})

it('can trade a first sheep obtained at the start of breeding', () => {
  const session = mixedSession(4, (s, p) => {
    p.occupationPlayed = [id]
    p.minorPlayed = ['E083_ShepherdsWhistle']
    p.stableTiles = [{ row: 0, col: 2 }]
    for (const q of s.players) markAllWorkersUsed(s, q)
  })
  const r = autoAdvanceRoundEnd(session, { onChoice: i => {
    if (i.sourceCard === id) expect(session.state.players[0]!.resources.sheep).toBe(1)
    return resolveNonSkipChoice(session, session.getState())
  } })
  expect(r.state.players[0]!.resources).toMatchObject({ sheep: 0, boar: 1 })
})
