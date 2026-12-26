import { expect, it } from 'vitest'
import { mixedSession, revealSpace } from './_helpers/classic-mixed-session'
import { playImprovement } from './_helpers/card-play-lifecycle'
import { confirmTurns } from './_helpers/classic-fl'
import { goodsOf, ok } from './_helpers/single-card-session'
import type { SessionResponse } from '../game/authoritative-session'

const id = 'H067_Clapper'
const start = (space = 'wish-children') => mixedSession(space === 'wish-children' ? 7 : 13, (state, player, opponent) => {
  player.minorPlayed = [id, 'B068_Beanfield']
  revealSpace(state, space)
  for (const actor of [player, opponent]) {
    actor.roomTiles.push({ row: 1, col: 1 })
    actor.rooms++
  }
  player.fields = [
    { row: 0, col: 2, stacks: [{ kind: 'grain', remaining: 3 }] },
    { row: 0, col: 3, stacks: [{ kind: 'vegetable', remaining: 2 }] },
    { row: 0, col: 4, stacks: [] },
    { row: 1, col: 4, stacks: [{ kind: 'grain', remaining: 1 }] },
  ]
})
const crops = (response: SessionResponse) => response.state.players[0]!.fields.map(({ stacks }) => stacks[0]?.remaining ?? 0)

it('gives 1 grain when played', () => {
  const session = mixedSession(5, (_, player) => {
    player.minorHand = [id]
    player.resources.wood = 1
  })
  expect(goodsOf(playImprovement(session, id))).toMatchObject({ wood: 0, grain: 1 })
})

it.each(['wish-children', 'urgent-wish-children'])('adds 1 grain to each grain field on %s', space => {
  const response = ok(start(space).takeAction(0, space))
  expect(crops(response)).toEqual([4, 2, 0, 2])
  expect(goodsOf(response).grain).toBe(0)
})

it('stays silent on another space and when another player wishes for children', () => {
  const session = start()
  expect(crops(confirmTurns(session, ok(session.takeAction(0, 'forest'))))).toEqual([3, 2, 0, 1])
  expect(crops(ok(session.takeAction(1, 'wish-children')))).toEqual([3, 2, 0, 1])
})
