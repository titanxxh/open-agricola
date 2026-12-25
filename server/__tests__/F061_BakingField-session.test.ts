import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playImprovement } from './_helpers/card-play-lifecycle'
import { endRound, goodsOf, offers, ok } from './_helpers/single-card-session'
import { deriveVirtualTileCol, getLogicalFields, mutateLogicalFields } from '../../shared/cards/helpers/card-field'

const id = 'F061_BakingField'
const start = (improvements: string[]) => mixedSession(4, (s, p) => {
  p.minorPlayed = [id]
  p.improvements = improvements
  s.availableMajorImprovements = s.availableMajorImprovements.filter(card => !improvements.includes(card))
  mutateLogicalFields(s, p).place({ row: -1, col: deriveVirtualTileCol(id, 0) }, 'grain', 3)
})
const harvest = (session: ReturnType<typeof start>, choice?: string) => {
  let asked: string[] = []
  let food: (number | undefined)[] = []
  const r = endRound(session, interaction => {
    if (interaction.sourceCard === id) {
      asked = interaction.request.options!.map(option => option.value)
      food = interaction.request.options!.map(option => option.effectPreview?.resourcesGained?.food)
    }
    return session.resolveChoice(interaction.playerIndex, interaction.sourceCard === id && choice ? choice : interaction.request.options!.at(-1)!.value)
  })
  return { r, asked, food }
}
const left = (r: ReturnType<typeof harvest>['r']) =>
  getLogicalFields(r.state.players[0]!).find(field => field.sourceCard === id)!.stacks[0]!.remaining

it('bakes the harvested grain with any one Baking Improvement', () => {
  const { r, asked, food } = harvest(start(['Major_ClayOven', 'Major_Fireplace1']), 'Major_ClayOven')
  expect(food).toEqual([5, 2, undefined])
  expect(asked).toEqual(['Major_ClayOven', 'Major_Fireplace1', '__skip__'])
  expect(goodsOf(r)).toMatchObject({ grain: 0, food: 10 + 5 - 4 })
  expect(left(r)).toBe(2)
})

it('returns the harvested grain when the player does not bake', () => {
  const { r } = harvest(start(['Major_ClayOven']), '__skip__')
  expect(goodsOf(r)).toMatchObject({ grain: 0, food: 6 })
})

it('returns the grain without a prompt when no Baking Improvement is left', () => {
  const { r, asked } = harvest(start([]))
  expect(asked).toEqual([])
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
