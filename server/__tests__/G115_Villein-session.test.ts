import { loadTestCardImpls } from './_helpers/session-fixtures'
import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playOccupation, playMinor } from './_helpers/card-regression-session'
import { resolveNonSkipChoice } from './_helpers/trigger-select'
import { ok } from './_helpers/single-card-session'

const id = 'G115_Villein'

it.each(['itself', 'later', 'passing', 'no seed', 'no oven'])('after card %s', mode => {
  const session = mixedSession(6, (_, p) => {
    p.occupationHand = mode === 'later' ? ['A116_WoodCutter'] : [id]
    if (mode !== 'itself' && mode !== 'no seed') p.occupationPlayed = [id]
    p.resources.grain = mode === 'no seed' ? 0 : 1
    p.minorHand = ['H004_BuildingMaterial']
    p.fields = [{ row: 0, col: 2, stacks: [] }]
    if (mode === 'passing') p.improvements = ['Major_ClayOven']
  })
  const bake = mode === 'passing' || mode === 'no oven'
  let r = bake ? playMinor(session, 'H004_BuildingMaterial') : playOccupation(session, mode === 'later' ? 'A116_WoodCutter' : id)
  let times = 0
  for (let k = 0; k < 6 && r.interaction.stateId === 'wait' && r.interaction.request.kind !== 'confirm-next-player'; k++) {
    if (r.interaction.request.kind === 'farm-select') r = session.commitSelectionChoice(0, { crops: [{ row: 0, col: 2, crop: 'grain' }] })
    else {
      if (r.interaction.sourceCard === id && r.interaction.promptKey !== 'ui.interactionBakeBreadChoice') times++
      r = resolveNonSkipChoice(session, r)
    }
  }
  ok(r)
  expect(times).toBe(Number(!mode.startsWith('no ')))
  const p = r.state.players[0]!
  if (bake) expect(p.resources.food).toBe(mode === 'passing' ? 15 : 10)
  else expect(p.fields[0]!.stacks.length).toBe(Number(mode !== 'no seed'))
})

it('accepts a second occupation granted by an improvement', () => {
  const session = mixedSession(6, (_, p) => {
    p.occupationPlayed = [id]
    p.occupationHand = ['A116_WoodCutter']
    p.minorHand = ['H004_BuildingMaterial']
    p.resources.grain = 1
    p.fields = [{ row: 0, col: 1, stacks: [] }]
  })
  loadTestCardImpls(session, { H004_BuildingMaterial: { effect: { id: 'H004_BuildingMaterial',
    onBuy: () => ({ type: 'leaf', actionId: 'occupation', sourceCard: 'H004_BuildingMaterial', params: { exactCost: {} } }),
  } } })
  let r = playMinor(session, 'H004_BuildingMaterial')
  while (r.interaction.stateId === 'wait' && r.interaction.request.kind === 'choice') r = resolveNonSkipChoice(session, r)
  expect(r.state.players[0]!.occupationPlayed).toContain('A116_WoodCutter')
  expect(r.interaction).toMatchObject({ request: { kind: 'farm-select' } })
  r = session.commitSelectionChoice(0, { crops: [{ row: 0, col: 1, crop: 'grain' }] })
  expect(r.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
})

it.each(['itself', 'other', 'passing'])('checks before-actions for a crop from %s', mode => {
  const session = mixedSession(6, (_, p) => {
    p.occupationHand = mode === 'itself' ? [id] : ['A116_WoodCutter']
    if (mode !== 'itself') p.occupationPlayed = [id]
    p.minorHand = ['H004_BuildingMaterial']
    p.fields = [0, 1, 2].map(col => ({ row: 0, col, stacks: [] }))
    p.minorPlayed = mode === 'passing' ? ['D066_PotterCeramics'] : ['A065_SeedPellets']
    if (mode === 'passing') {
      p.resources.clay = 1
      p.improvements = ['Major_ClayOven']
    }
  })
  let r = mode === 'passing' ? playMinor(session, 'H004_BuildingMaterial')
    : playOccupation(session, mode === 'itself' ? id : 'A116_WoodCutter')
  for (let n = 0; n < 6 && r.interaction.request.kind !== 'confirm-next-player'; n++) {
    r = r.interaction.request.kind === 'farm-select'
      ? session.commitSelectionChoice(0, { crops: [{ row: 0, col: 2, crop: 'grain' }] })
      : resolveNonSkipChoice(session, r)
  }
  ok(r)
  const p = r.state.players[0]!
  if (mode === 'passing') expect(p.resources).toMatchObject({ food: 15, grain: 0, clay: 0 })
  else expect(p.fields[2]!.stacks).toEqual([{ kind: 'grain', remaining: 3 }])
})
