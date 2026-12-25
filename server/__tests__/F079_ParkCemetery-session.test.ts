import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playMinor } from './_helpers/card-regression-session'
import { resolveNonSkipChoice, resolveSkipChoice } from './_helpers/trigger-select'
import { goodsOf, ok } from './_helpers/single-card-session'

const id = 'F079_ParkCemetery'

const attached = (stone: number) => stone ? [{ spaceId: 'farmland', resources: { stone } }] : []

it('attaches three stones', () => {
  const session = mixedSession(6, (_, p) => { p.minorHand = [id] })
  expect(playMinor(session, id).state.players[0]!.cardStates[id]?.extraData?.actionSpaceAttachments).toEqual(attached(3))
})

it.each([true, false])('lets an opponent take the last stone %s', take => {
  const session = mixedSession(6, (_, _p, q) => {
    q.minorPlayed = [id]
    q.cardStates[id] = { extraData: { actionSpaceAttachments: attached(1) } }
  })
  const r = ok((take ? resolveNonSkipChoice : resolveSkipChoice)(session, session.takeAction(0, 'farmland')))
  expect(goodsOf(r).stone).toBe(Number(take))
  expect(r.state.players[1]!.cardStates[id]?.extraData?.actionSpaceAttachments).toEqual(attached(Number(!take)))
  expect(r.state.players[1]!.minorPlayed).toContain(id)
})

it.each([0, 1])('a later anytime window with %i stones', stone => {
  const session = mixedSession(7, (_, p) => {
    p.minorPlayed = [id]
    p.cardStates[id] = { extraData: { actionSpaceAttachments: attached(stone) } }
  })
  const key = id + '-plow'
  expect(session.getState().interaction.anytimeActions.some(a => a.id === key)).toBe(!stone)
  if (stone) return
  ok(session.takeAnytimeAction(0, key))
  const r = ok(session.commitSelectionChoice(0, { tile: { row: 0, col: 1 } }))
  expect(r.state.players[0]!.minorPlayed).not.toContain(id)
  expect(r.state.players[0]!.fields).toHaveLength(1)
})
