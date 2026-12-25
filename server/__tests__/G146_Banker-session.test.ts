import { expect, it } from 'vitest'
import { filterSerializedStateForPlayer, serializeSessionSnapshot } from '../../shared/session/serialization'
import { readCardExtraData } from '../../shared/cards/helpers/card-state'
import { playOccupation } from './_helpers/card-regression-session'
import { mixedSession } from './_helpers/classic-mixed-session'
import { endRound, goodsOf, offers, ok, stock } from './_helpers/single-card-session'
import type { SessionResponse } from '../game/authoritative-session'

const id = 'G146_Banker'
const start = (space?: string) => mixedSession(3, (s, p) => {
  if (space) {
    p.occupationPlayed = [id]
    p.cardStates[id] = { extraData: { space } }
  } else p.occupationHand = [id]
  stock(s, 'forest', { wood: 3 })
  for (const player of s.players) player.resources.wood = 0
}, 3)
const marker = (r: SessionResponse) => readCardExtraData(r.state.players[0]!, id, 'space')

it('marks an action space when played', () => {
  const session = start()
  const r = playOccupation(session, id)
  expect(offers(r).map(offer => offer.value)).toContain('forest')
  expect(marker(ok(session.resolveChoice(0, 'forest')))).toBe('forest')
})

it('gives whoever uses the marked accumulation space one more good', () => {
  expect(goodsOf(ok(start('forest').takeAction(0, 'forest'))).wood).toBe(4)
  const session = start('forest')
  ok(session.takeAction(0, 'day-laborer'))
  ok(session.resolveChoice(1, 'confirm'))
  const r = ok(session.takeAction(1, 'forest'))
  expect([goodsOf(r).wood, goodsOf(r, 1).wood]).toEqual([0, 4])
})

it.each([['clay-pit', 'forest', 'wood', 3], ['day-laborer', 'day-laborer', 'food', 12]] as const)('gives nothing more with the token on %s and %s used', (space, used, good, amount) => {
  expect(goodsOf(ok(start(space).takeAction(0, used)))[good]).toBe(amount)
})

it('moves the token to an adjacent space at the start of the next round', () => {
  let options: string[] = []
  const session = start('forest')
  const r = endRound(session, ({ playerIndex, request }) => {
    options = request.options!.map(option => option.value)
    return session.resolveChoice(playerIndex, 'clay-pit')
  })
  expect(options).toContain('clay-pit')
  expect(options).not.toContain('forest')
  expect(marker(r)).toBe('clay-pit')
})

it('shows both the owner and an opponent which space is marked', () => {
  const session = start()
  playOccupation(session, id)
  ok(session.resolveChoice(0, 'forest'))
  const { state } = session
  const { nameKey } = state.actionSpaces.find(space => space.id === 'forest')!
  for (const viewer of [0, 1]) {
    const seen = filterSerializedStateForPlayer(serializeSessionSnapshot(state, session).frame, [state.players[viewer]!.id])
    expect(seen.players[0]!.cardStatePresentation[id]).toMatchObject({ publicCardMarkers: [{ id: 'forest', labelKey: nameKey, sourceCardId: id }] })
  }
})

it('shows no mark before one is placed', () => {
  const session = mixedSession(3, (_, p) => { p.occupationPlayed = [id] }, 3)
  const [owner] = serializeSessionSnapshot(session.state, session).frame.players
  expect(owner!.cardStatePresentation[id]?.publicCardMarkers ?? []).toEqual([])
})
