import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playImprovement } from './_helpers/card-play-lifecycle'
import { endRound, goodsOf, offers, ok } from './_helpers/single-card-session'
import { deriveVirtualTileCol, getLogicalFields, mutateLogicalFields } from '../../shared/cards/helpers/card-field'

const id = 'F061_BakingField'
const start = (improvements: string[], { minors = [] as string[], grain = 0 } = {}) => mixedSession(4, (s, p) => {
  p.minorPlayed = [id, ...minors]
  p.improvements = improvements
  p.resources.grain = grain
  s.availableMajorImprovements = s.availableMajorImprovements.filter(card => !improvements.includes(card))
  mutateLogicalFields(s, p).place({ row: -1, col: deriveVirtualTileCol(id, 0) }, 'grain', 3)
})
const harvest = (session: ReturnType<typeof start>, ...choices: string[]) => {
  const asked: { source?: string; values: string[]; food: (number | undefined)[] }[] = []
  const r = endRound(session, interaction => {
    const options = interaction.request.options!
    asked.push({ source: interaction.sourceCard, values: options.map(option => option.value),
      food: options.map(option => option.effectPreview?.resourcesGained?.food) })
    const wanted = options.find(option => choices.includes(option.value))
      ?? (choices.length && [id, 'D066_PotterCeramics'].includes(interaction.sourceCard ?? '') ? options[0]! : options.at(-1)!)
    return session.resolveChoice(interaction.playerIndex, wanted.value)
  })
  return { r, asked }
}
const left = (r: ReturnType<typeof harvest>['r']) =>
  getLogicalFields(r.state.players[0]!).find(field => field.sourceCard === id)!.stacks[0]!.remaining

it.each([0, 2])('bakes the harvested grain with any one Baking Improvement and keeps %i other grain', grain => {
  const { r, asked } = harvest(start(['Major_ClayOven', 'Major_Fireplace1'], { grain }), 'Major_ClayOven')
  expect(asked.find(({ values }) => values.includes('Major_ClayOven'))).toMatchObject({ source: id, food: expect.arrayContaining([5, 2]) })
  expect(goodsOf(r)).toMatchObject({ grain, food: 10 + 5 - 4 })
  expect(left(r)).toBe(2)
})

it('lets other cards react to the baking', () => {
  const { asked } = harvest(start(['Major_ClayOven'], { minors: ['F039_Cookies'] }), 'Major_ClayOven')
  expect(asked.some(({ source }) => source === 'F039_Cookies')).toBe(true)
})

it('keeps grain that another card gives for the baking', () => {
  const session = start(['Major_ClayOven'], { minors: ['D066_PotterCeramics'] })
  session.state.players[0]!.resources.clay = 1
  const { r } = harvest(session, 'Major_ClayOven')
  expect(goodsOf(r)).toMatchObject({ clay: 0, grain: 1, food: 10 + 5 - 4 })
})

it.each([0, 2])('returns only the harvested grain when the player does not bake (%i other grain)', grain => {
  const { r } = harvest(start(['Major_ClayOven'], { grain }), '__skip__')
  expect(goodsOf(r)).toMatchObject({ grain, food: 6 })
})

it('returns the grain without a prompt when no Baking Improvement is left', () => {
  const { r, asked } = harvest(start([]))
  expect(asked.filter(({ source }) => source === id)).toEqual([])
  expect(goodsOf(r)).toMatchObject({ grain: 0, food: 6 })
})

it.each([[['Major_ClayOven'], true], [[], false]])('with %j it can be played: %s', (improvements, playable) => {
  const session = mixedSession(4, (s, p) => {
    p.minorHand = [id]
    p.occupationPlayed = ['A116_WoodCutter', 'B121_Geologist']
    p.improvements = improvements
    s.availableMajorImprovements = s.availableMajorImprovements.filter(card => !improvements.includes(card))
  })
  if (playable) {
    expect(ok(playImprovement(session, id)).state.players[0]!.minorPlayed).toEqual([id])
    return
  }
  const r = session.takeAction(0, 'major-improvement')
  expect(offers(r).some(offer => offer.value === id)).toBe(false)
  expect(r.state.players[0]!.minorPlayed).toEqual([])
})
