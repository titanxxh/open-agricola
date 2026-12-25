import { expect, it } from 'vitest'
import { getUsedFarmyardTileKeys } from '../../shared/domain/farmyard-usage'
import { getFarmyardSpaceStates } from '../../shared/domain/farmyard-space-states'
import { mixedSession, revealSpace } from './_helpers/classic-mixed-session'
import { endRound, goodsOf, offers, ok } from './_helpers/single-card-session'
import type { SessionResponse } from '../game/authoritative-session'

const id = 'H118_LandscapeArchitect'
const space = (spaceKey: string, remaining: number) => ({ spaceKey, sourceCardId: id, kind: 'non-field-crop-space' as const, blocksPlacement: true as const, crop: { kind: 'wood' as const, remaining } })
const start = ({ wood = 5, spaces = [] as ReturnType<typeof space>[], round = 3, owned = true } = {}) => mixedSession(round, (s, p) => {
  revealSpace(s, 'grain-utilization')
  if (owned) p.occupationPlayed = [id]
  p.farmyardSpaceStates = spaces
  Object.assign(p.resources, { wood, grain: 0 })
})
const sow = (session: ReturnType<typeof start>) => {
  let r = ok(session.takeAction(0, 'grain-utilization'))
  for (let i = 0; i < 3 && r.interaction.stateId === 'wait' && r.interaction.request.kind === 'choice'; i += 1) {
    r = ok(session.resolveChoice(0, offers(r).find(offer => offer.value !== '__skip__')!.value))
  }
  return r
}
const crops = (...cols: number[]) => ({ crops: cols.map(col => ({ row: 0, col, crop: 'wood' as const })) })
const planted = (r: SessionResponse) => getFarmyardSpaceStates(r.state.players[0]!).map(state => [state.spaceKey, state.crop!.remaining])

it('plants wood on up to three unused spaces, which become used', () => {
  const session = start()
  sow(session)
  expect(session.commitSelectionChoice(0, crops(1, 2, 3, 4)).ok).toBe(false)
  const r = ok(session.commitSelectionChoice(0, crops(1, 2, 3)))
  expect(planted(r)).toEqual([['0-1', 3], ['0-2', 3], ['0-3', 3]])
  expect(goodsOf(r).wood).toBe(2)
  expect([...getUsedFarmyardTileKeys(r.state.players[0]!)]).toEqual(expect.arrayContaining(['0-1', '0-2', '0-3']))
})

it('counts spaces planted earlier towards the three', () => {
  const session = start({ spaces: [space('2-4', 1), space('2-3', 2)] })
  sow(session)
  expect(session.commitSelectionChoice(0, crops(1, 2)).ok).toBe(false)
  expect(planted(ok(session.commitSelectionChoice(0, crops(1))))).toEqual([['2-4', 1], ['2-3', 2], ['0-1', 3]])
})

it('harvests one wood per space and frees a space whose wood is gone', () => {
  const r = endRound(start({ round: 4, wood: 0, spaces: [space('0-1', 3), space('0-2', 1)] }))
  expect(planted(r)).toEqual([['0-1', 2]])
  expect(goodsOf(r).wood).toBe(2)
})

it.each([[{ wood: 0 }], [{ owned: false }], [{ spaces: [space('2-4', 1), space('2-3', 1), space('2-2', 1)] }]])('does not open the Sow action with %j', setup => {
  expect(start(setup).takeAction(0, 'grain-utilization').ok).toBe(false)
})
