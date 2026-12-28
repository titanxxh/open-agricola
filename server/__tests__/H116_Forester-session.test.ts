import { expect, it } from 'vitest'
import { deriveVirtualTileCol } from '../../shared/cards/helpers/card-field'
import { readCardExtraData } from '../../shared/cards/helpers/card-state'
import { mixedSession, revealSpace } from './_helpers/classic-mixed-session'
import { endRound, goodsOf, offers, ok, playMinor, waiting } from './_helpers/single-card-session'
import type { SessionResponse } from '../game/authoritative-session'

const id = 'H116_Forester'
const slot = (n: number) => ({ row: -1, col: deriveVirtualTileCol(id, n), crop: 'wood' as const })
const start = ({ wood = 5, stacks = [] as number[], fields = [] as { row: number; col: number }[], grain = 0, round = 3, occupations = [id] } = {}) => mixedSession(round, (s, p) => {
  revealSpace(s, 'grain-utilization')
  p.occupationPlayed = occupations
  p.fields = fields.map(tile => ({ ...tile, stacks: [] }))
  Object.assign(p.resources, { wood, grain })
  if (stacks.length) p.cardStates[id] = { extraData: { stacks } }
})
const planted = (r: SessionResponse) => readCardExtraData(r.state.players[0]!, id, 'stacks') ?? []

const sowRequest = (session: ReturnType<typeof start>) => {
  let r = ok(session.takeAction(0, 'grain-utilization'))
  for (let i = 0; i < 3 && r.interaction.stateId === 'wait' && r.interaction.request.kind === 'choice'; i += 1) {
    r = ok(session.resolveChoice(0, r.interaction.request.options!.find(option => option.value !== '__skip__')!.value))
  }
  return r
}

it('plants up to four stacks of wood on the card with a Sow action', () => {
  const session = start()
  const r = sowRequest(session)
  expect(r.interaction).toMatchObject({ request: { kind: 'farm-select' } })
  const done = ok(session.commitSelectionChoice(0, { crops: [0, 1, 2, 3].map(slot) }))
  expect(planted(done)).toEqual([3, 3, 3, 3])
  expect(goodsOf(done).wood).toBe(1)
})

it('harvests one wood from each stack', () => {
  const r = endRound(start({ round: 4, wood: 0, stacks: [3, 1] }))
  expect(planted(r)).toEqual([2])
  expect(goodsOf(r).wood).toBe(2)
})

const furrows = (grain: number, occupations = [id]) => {
  const session = mixedSession(3, (_, p) => {
    p.occupationPlayed = occupations
    p.minorHand = ['D003_Furrows']
    p.fields = [{ row: 0, col: 1, stacks: [] }, { row: 0, col: 2, stacks: [] }]
    Object.assign(p.resources, { wood: 5, grain })
  })
  return { session, r: playMinor(session, 'D003_Furrows') }
}

it('is not offered by a Sow action limited to one field', () => {
  const { session, r: played } = furrows(1)
  let r = played
  while (waiting(r).request.kind === 'choice') r = ok(session.resolveChoice(0, offers(r).find(offer => offer.value !== '__skip__')!.value))
  expect(session.commitSelectionChoice(0, { crops: [slot(0)] }).ok).toBe(false)
  const done = ok(session.commitSelectionChoice(0, { crops: [{ row: 0, col: 1, crop: 'grain' }] }))
  expect(planted(done)).toEqual([])
  expect(readCardExtraData(done.state.players[0]!, id, 'sowClosed')).toBe(false)
})

it.each([[[id]], [[id, 'H118_LandscapeArchitect']]])('does not make a limited Sow action possible with wood alone: %j', occupations => {
  const { r } = furrows(0, occupations)
  expect(offers(r)).toEqual([])
  expect(waiting(r).request.kind).not.toBe('farm-select')
})

it('does not open the Sow action without wood', () => {
  expect(start({ wood: 0 }).takeAction(0, 'grain-utilization').ok).toBe(false)
})

it.each([[[3, 3], 2], [[3, 2, 1], 1]])('holds four stacks in all: %j leaves room for %i', (stacks, room) => {
  const session = start({ stacks })
  sowRequest(session)
  const slots = [0, 1, 2, 3].slice(stacks.length).map(slot)
  expect(slots).toHaveLength(room)
  expect(session.commitSelectionChoice(0, { crops: [slot(0), ...slots] }).ok).toBe(false)
  expect(planted(ok(session.commitSelectionChoice(0, { crops: slots })))).toEqual([...stacks, ...slots.map(() => 3)])
})

it('does not open the Sow action with four stacks on the card', () => {
  expect(start({ stacks: [3, 3, 2, 1] }).takeAction(0, 'grain-utilization').ok).toBe(false)
})

it.each([[[3, 1], true], [[3], false]])('counts its wood as harvested goods for Farm School: %j', (stacks, offered) => {
  const session = mixedSession(4, (_, p) => {
    p.occupationPlayed = [id]
    p.occupationHand = ['B121_Geologist']
    p.minorPlayed = ['CWM078_FarmSchool']
    p.fields = []
    p.cardStates[id] = { extraData: { stacks } }
  })
  let asked = false
  endRound(session, ({ playerIndex, request, sourceCard }) => {
    if (sourceCard === 'CWM078_FarmSchool') asked = true
    return session.resolveChoice(playerIndex, request.options!.at(-1)!.value)
  })
  expect(asked).toBe(offered)
})
