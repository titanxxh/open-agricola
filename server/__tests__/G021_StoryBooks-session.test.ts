import { afterEach, expect, it } from 'vitest'
import { revealRoundSpaces } from './_helpers/session-fixtures'
import { sessionOptions } from './_helpers/card-regression-session'
import { accept, cardSession, disposeCardSessions, ok, endRound } from './_helpers/single-card-session'

afterEach(disposeCardSessions)

it.each([true, false])('G021 in hand when growing %s', growth => {
  const id = 'G021_StoryBooks'
  const s = cardSession({ round: 8 }, (player, state) => {
    for (const participant of state.players) participant.resources.food = 12

    player.minorHand = [id]
    player.rooms = 3
    player.roomTiles.push({ row: 0, col: 0 })
    Object.assign(player.resources, { wood: 1, reed: 1 })
    revealRoundSpaces(state, 'wish-children')
  })
  let r = ok(s.takeAction(0, growth ? 'wish-children' : 'meeting-place'))
  for (let j = 0; j < 5 && r.state.players[0]!.minorHand.includes(id); j++) {
    if (sessionOptions(r).some(o => o.value === id)) r = ok(s.resolveChoice(0, id))
    else r = accept(s, r)
  }
  expect(r.state.players[0]!.minorPlayed).toContain(id)
  expect(r.state.players[0]!.cardStates?.[id]?.extraData?.growth).toBe(growth ? 8 : undefined)
})

it.each([5, 4])('G021 stored growth from round %i at work end', growth => {
  const s = cardSession({ round: 5 }, (player, state) => {
    for (const participant of state.players) participant.resources.food = 12

    player.minorPlayed = ['G021_StoryBooks']
    player.cardStates = { G021_StoryBooks: { extraData: { growth } } }
  })
  const r = endRound(s, i => {
    if (i.request.kind !== 'choice') return
    expect(i.request.options).toHaveLength(3)
    return s.resolveChoice(
      i.playerIndex,
      i.request.options!.find(
        o => o.effectPreview?.kind === 'resourceExchange' && o.effectPreview.resourcesGained?.sheep === 1,
      )!.value,
    )
  })
  expect(r.state.players[0]!.resources.sheep).toBe(growth === 5 ? 1 : 0)
})

it('G021 also offers a horse in a Moor game', () => {
  const session = cardSession({ round: 5, moor: true }, player => {
    player.minorPlayed = ['G021_StoryBooks']
    player.cardStates = { G021_StoryBooks: { extraData: { growth: 5 } } }
  })
  const response = endRound(session, interaction => {
    if (interaction.request.kind !== 'choice') return
    const options = interaction.request.options!
    expect(options).toHaveLength(4)
    const horse = options.find(
      option => option.effectPreview?.kind === 'resourceExchange' && option.effectPreview.resourcesGained?.horse === 1,
    )
    return session.resolveChoice(interaction.playerIndex, horse!.value)
  })
  expect(response.state.players[0]!.resources.horse).toBe(1)
})
