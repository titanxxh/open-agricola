import { afterEach, expect, it } from 'vitest'
import { playMinor, playOccupation } from './_helpers/card-regression-session'
import { cardSession, disposeCardSessions, ok } from './_helpers/single-card-session'

afterEach(disposeCardSessions)

it.each([true, false])('G162 already rich on play %s', rich => {
  const id = 'G162_WholesaleAgent'
  const s = cardSession({ round: 5 }, player => {
    player.occupationHand = [id]
    if (rich) Object.assign(player.resources, { wood: 9, clay: 7, stone: 5, reed: 3 })
  })
  const r = ok(playOccupation(s, id))
  expect(r.state.players[0]!.resources).toMatchObject(
    rich ? { wood: 11, clay: 9, stone: 7, reed: 5 } : { wood: 0, clay: 0, stone: 0, reed: 0 },
  )
  expect(r.state.players[0]!.cardStates![id]!.counters?.wood).toBe(rich ? 0 : 2)
})

it.each([8, 7])('G162 incoming from other player at %i', wood => {
  const id = 'G162_WholesaleAgent'
  const s = cardSession({ round: 5 }, (_player, state) => {
    const [p, q] = state.players
    p!.minorHand = ['F003_Hammer']
    p!.resources.wood = 1
    q!.resources.wood = wood
    q!.occupationPlayed = [id]
    q!.cardStates = { [id]: { counters: { wood: 2 } } }
    q!.fenceSegments = ['H-0-1', 'H-1-1', 'V-0-1', 'V-0-2'].map(edge => ({
      edge,
      type: 'fence',
      source: { kind: 'own', ownerPlayerId: q!.id },
    }))
  })
  let r = ok(playMinor(s, 'F003_Hammer'))
  for (
    let i = 0;
    i < 3 && r.interaction.stateId === 'wait' && r.interaction.request.kind === 'confirm-player-switch';
    i++
  )
    r = ok(s.resolveChoice(r.interaction.request.fromPlayerIndex, 'confirm'))
  expect(r.state.players[1]!.resources.wood).toBe(wood === 8 ? 11 : 8)
  expect(r.state.players[1]!.cardStates![id]!.counters?.wood).toBe(wood === 8 ? 0 : 2)
})
