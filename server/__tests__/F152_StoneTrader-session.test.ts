import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { loadTestCardImpls } from './_helpers/session-fixtures'
import { createPartialTakeFromSpaceLeaf } from '../../shared/cards/helpers/partial-take'
import { resolveNonSkipChoice } from './_helpers/trigger-select'
import { playMinor } from './_helpers/card-regression-session'
import { goodsOf } from './_helpers/single-card-session'

const id = 'F152_StoneTrader'

it.each(['partial', 'gift', 'short', 'no stone cost'])('stone offer %s', mode => {
  const sourceCard = 'H004_BuildingMaterial'
  const target = 'B065_GrainDepot'
  const session = mixedSession(8, (s, p) => {
    p.occupationPlayed = [id]
    p.minorHand = [sourceCard, 'G043_FoodStorehouse', ...(mode === 'no stone cost' ? [] : [target])]
    p.resources.wood = 2
    p.resources.food = Number(mode !== 'short')
    s.availableMajorImprovements = []
    s.actionSpaces.find(a => a.id === 'forest')!.resources.stone = 2
  })
  loadTestCardImpls(session, { [sourceCard]: { effect: { id: sourceCard, onBuy: () => mode === 'gift'
    ? { type: 'leaf', actionId: 'gain', sourceCard, params: { stone: 1 } }
    : createPartialTakeFromSpaceLeaf({ sourceCard, targetSpaceId: 'forest', resource: 'stone' }) } } })
  let r = playMinor(session, sourceCard)
  if (mode === 'partial') {
    r = resolveNonSkipChoice(session, r)
    if (r.state.players[0]!.minorHand.includes(target)) r = session.resolveChoice(0, target)
  }
  expect(r.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  expect(goodsOf(r)).toMatchObject({ wood: mode === 'partial' ? 0 : 2, stone: 1, food: Number(mode === 'gift' || mode === 'no stone cost') })
  expect(r.state.players[0]!.minorPlayed.includes(target)).toBe(mode === 'partial')
})

it.each([true, false])('checks the improvement after reserving the fee with Engineer %s', engineer => {
  const target = 'D044_ForestWell'
  const session = mixedSession(14, (s, p) => {
    p.occupationPlayed = [id, engineer ? 'F140_Engineer' : 'A098_StableArchitect']
    p.minorHand = [target]
    p.resources.food = 1
    s.availableMajorImprovements = []
    s.actionSpaces.find(space => space.id === 'western-quarry')!.resources.stone = 1
  })
  let r = session.takeAction(0, 'western-quarry')
  if (engineer) r = resolveNonSkipChoice(session, r)
  expect(r.ok).toBe(true)
  expect(r.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  expect(r.state.players[0]!.minorPlayed.includes(target)).toBe(engineer)
  expect(goodsOf(r)).toMatchObject({ food: 1, stone: Number(!engineer) })
})
