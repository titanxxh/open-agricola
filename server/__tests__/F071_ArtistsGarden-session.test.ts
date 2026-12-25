import { afterEach, expect, it } from 'vitest'
import { cardSession, disposeCardSessions, endRound } from './_helpers/single-card-session'

afterEach(disposeCardSessions)

it.each([true, false])('F071 one multi-slot field %s', take => {
  const s = cardSession({ round: 5 }, (player, state) => {
    player.pastures = []
    for (const participant of state.players) participant.resources.food = 12

    player.minorPlayed = ['F071_ArtistsGarden', 'G071_DualField']
    player.cardStates = {
      G071_DualField: {
        extraData: {
          cardFieldStacks: [
            { crop: 'grain', remaining: 2 },
            { crop: 'vegetable', remaining: 2 },
          ],
        },
      },
    }
    player.fields = [{ row: 1, col: 2, stacks: [{ kind: 'grain', remaining: 3 }] }]
  })
  const r = endRound(s, i => {
    if (i.request.kind !== 'choice') return
    const options = i.request.options ?? []
    const pick = options.find(o => o.labelKey === 'cards.G071_DualField.name')
    return s.resolveChoice(0, take ? pick!.value : 'pass')
  })
  expect(r.state.players[0]!.resources).toMatchObject({ grain: Number(take), vegetable: Number(take) })
  expect(r.state.players[0]!.fields[0]!.stacks[0]!.remaining).toBe(3)
})
