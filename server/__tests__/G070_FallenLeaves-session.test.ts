import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playMinor } from './_helpers/card-regression-session'
import { resolveNonSkipChoice, resolveSkipChoice } from './_helpers/trigger-select'
import { goodsOf, ok } from './_helpers/single-card-session'

const id = 'G070_FallenLeaves'

it('attaches two reed', () => {
  const session = mixedSession(6, (_, p) => { p.minorHand = [id] })
  expect(playMinor(session, id).state.players[0]!.cardStates[id]?.extraData?.actionSpaceAttachments)
    .toEqual([{ spaceId: 'grain-seeds', resources: { reed: 2 } }])
})

it.each([0, 1, 2, -1])('another player takes from %i', n => {
  const session = mixedSession(6, s => {
    const owner = s.players[2]!
    owner.minorPlayed = [id]
    owner.cardStates[id] = { extraData: { actionSpaceAttachments: n ? [{ spaceId: 'grain-seeds', resources: { reed: Math.abs(n) } }] : [] } }
  }, 3)
  let r = session.takeAction(0, 'grain-seeds')
  if (n) {
    expect(r.interaction).toMatchObject({ playerIndex: 0 })
    r = n < 0 ? resolveSkipChoice(session, r) : resolveNonSkipChoice(session, r)
  }
  ok(r)
  expect(goodsOf(r)).toMatchObject({ reed: Number(n > 0), vegetable: 0 })
  expect(goodsOf(r, 2)).toMatchObject({ reed: 0, vegetable: Number(n === 1) })
  expect(r.state.players[2]!.cardStates[id]?.extraData?.actionSpaceAttachments)
    .toEqual(n === 2 || n === -1 ? [{ spaceId: 'grain-seeds', resources: { reed: 1 } }] : [])
})
