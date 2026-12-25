import { confirmTurns } from './_helpers/classic-fl'
import { afterEach, expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playMinor } from './_helpers/card-regression-session'
import { resolveNonSkipChoice } from './_helpers/trigger-select'
import { getAvailableStableSupplyCount } from '../../shared/domain/supply-tokens'
import { cardSession, disposeCardSessions, goodsOf, ok } from './_helpers/single-card-session'

afterEach(disposeCardSessions)

const id = 'F081_StorageShed'

it('permanently holds one stable', () => {
  const session = mixedSession(7, (_, p) => {
    p.minorHand = [id]
    p.stableTiles = [{ row: 1, col: 2 }]
  })
  const start = playMinor(session, id)
  ok(start)
  const r = session.commitSelectionChoice(0, { positions: [{ row: 1, col: 2 }] })
  expect(r.state.players[0]!.stableTiles).toHaveLength(0)
  expect(r.state.players[0]!.cardStates[id]?.counters?.stable).toBe(1)
  expect(session.withCtx(() => getAvailableStableSupplyCount(r.state, r.state.players[0]!))).toBe(3)
})

it.each(['major', 'minor', 'short'])('mixed space %s', mode => {
  const session = mixedSession(7, (s, p) => {
    p.minorPlayed = [id]
    p.minorHand = ['A051_DriftNetBoat']
    p.resources.wood = Number(mode !== 'short')
    p.resources.reed = 1
    p.resources.clay = 2
    s.availableMajorImprovements = ['Major_Fireplace1']
  })
  let r = session.takeAction(0, 'major-improvement')
  const card = mode === 'major' ? 'Major_Fireplace1' : 'A051_DriftNetBoat'
  if (mode === 'short') {
    r = resolveNonSkipChoice(session, r)
  } else if (r.interaction.stateId === 'wait' && r.interaction.request.kind === 'choice') r = session.resolveChoice(0, card)
  if (mode === 'minor') r = resolveNonSkipChoice(session, r)
  ok(r)
  const p = r.state.players[0]!
  expect([...p.minorPlayed, ...p.improvements]).toContain(card)
  expect(p.resources.wood + p.resources.clay + p.resources.reed + p.resources.stone).toBe(mode === 'minor' ? 3 : 2)
})

it.each([0, 1])('only starts a minor-only purchase when a single gain covers the cost with %i reed', reed => {
  const card = 'A051_DriftNetBoat'
  const session = cardSession({ round: 7 }, p => {
    p.minorPlayed = [id]
    p.minorHand = [card]
    p.resources.reed = reed
  })
  let r = playMinor(session, card)
  if (reed) r = resolveNonSkipChoice(session, r)
  ok(r)
  expect(r.state.players[0]!.minorPlayed.includes(card)).toBe(reed === 1)
  expect(goodsOf(r)).toMatchObject({ wood: 0, clay: 0, stone: 0, reed: 0 })
  expect(r.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
})

it.each([true, false])('preserves Stone Company minimum payment when the minor costs stone %s', stone => {
  const card = stone ? 'E047_SyrupTap' : 'A051_DriftNetBoat'
  const session = cardSession({ round: 14 }, (p, s) => {
    p.minorPlayed = [id, 'A023_StoneCompany']
    p.minorHand = [card]
    p.resources.reed = 1
    s.availableMajorImprovements = []
    s.actionSpaces.find(a => a.id === 'western-quarry')!.resources.stone = 1
  })
  let result = ok(session.takeAction(0, 'western-quarry'))
  if (stone) {
    for (let i = 0; i < 4 && result.interaction.request.kind !== 'confirm-next-player'; i++) {
      result = ok(resolveNonSkipChoice(session, result))
    }
  }
  expect(result.state.players[0]!.minorPlayed.includes(card), JSON.stringify(result.interaction)).toBe(stone)
  expect(goodsOf(result)).toMatchObject({ stone: Number(!stone), reed: 1, wood: 0 })
  expect(result.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
})

it('keeps the same stable reserved when moving a Farm Hand stable to Storage Shed', () => {
  const hand = 'B085_FarmHand'
  const tile = { row: 0, col: 2 }
  const session = cardSession({ round: 7 }, player => {
    player.occupationPlayed = [hand]
    player.minorHand = [id]
    player.pastures = []
    player.resources.wood = 2
    player.fields = [tile, { row: 0, col: 3 }, { row: 1, col: 2 }, { row: 1, col: 3 }].map(position => ({ ...position, stacks: [] }))
  })
  const available = () => session.withCtx(() => getAvailableStableSupplyCount(session.state, session.state.players[0]!))
  expect(available()).toBe(4)
  ok(session.takeAction(0, 'farm-expansion'))
  confirmTurns(session, session.commitSelectionChoice(0, { specialStable: tile }))
  expect(available()).toBe(3)
  expect(session.state.players[0]!.cardStates[hand]?.extraData?.position).toEqual(tile)
  confirmTurns(session, session.takeAction(1, 'day-laborer'))
  ok(playMinor(session, id))
  expect(session.commitSelectionChoice(0, { positions: [{ row: 0, col: 3 }] }).ok).toBe(false)
  expect(session.state.players[0]!.cardStates[hand]?.extraData?.position).toEqual(tile)
  const result = ok(session.commitSelectionChoice(0, { positions: [tile] }))
  expect(result.state.players[0]!.cardStates[hand]?.extraData?.position).toBeUndefined()
  expect(result.state.players[0]!.cardStates[id]?.counters?.stable).toBe(1)
  expect(available()).toBe(3)
})

it.each([true, false])('can combine a building resource with before-purchase food from Engineer %s', engineer => {
  const target = 'D044_ForestWell'
  const session = cardSession({ round: 14 }, (p, s) => {
    p.occupationPlayed = ['F152_StoneTrader', engineer ? 'F140_Engineer' : 'A098_StableArchitect']
    p.minorPlayed = [id]
    p.minorHand = [target]
    s.availableMajorImprovements = []
  })
  let r = session.takeAction(0, 'major-improvement')
  expect(r.ok).toBe(engineer)
  if (engineer) {
    for (let n = 0; n < 4 && r.interaction.request.kind !== 'confirm-next-player'; n++) {
      r = ok(resolveNonSkipChoice(session, r))
    }
    expect(r.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  }
  expect(r.state.players[0]!.minorPlayed.includes(target)).toBe(engineer)
  expect(goodsOf(r)).toMatchObject({ wood: 0, stone: 0, clay: 0, reed: 0, food: Number(engineer) })
})
