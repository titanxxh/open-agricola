import { afterEach, expect, it, onTestFinished } from 'vitest'
import { isCardFlagged } from '../../shared/cards/helpers/card-state'
import { sessionOptions } from './_helpers/card-regression-session'
import { createWorkSession, forkSession } from './_helpers/session-fixtures'
import { accept, cardSession, disposeCardSessions, ok } from './_helpers/single-card-session'

afterEach(disposeCardSessions)

it.each([true, false])('F020 %s has space for second field', has => {
  const id = 'F020_IronPlow'
  const s = cardSession({ round: 5 }, player => {
    player.pastures = []

    player.minorPlayed = [id]
    player.resources.grain = 1
    if (!has)
      player.fields = Array.from({ length: 12 }, (_, n) => ({ row: n % 3, col: 1 + Math.floor(n / 3), stacks: [] }))
  })
  const r = ok(s.takeAction(0, 'farmland'))
  const option = sessionOptions(r).find(o => o.sourceCard === id || o.labelKey === 'cards.' + id + '.name')
  expect(!!option).toBe(has)
  if (has) {
    const first = ok(s.resolveChoice(0, option!.value))
    expect(isCardFlagged(first.state.players[0]!, id)).toBe(false)
    const second = ok(s.commitSelectionChoice(0, { tile: { row: 0, col: 2 } }))
    expect(isCardFlagged(second.state.players[0]!, id)).toBe(true)
    const restored = forkSession(s)
    onTestFinished(() => restored.dispose())
    const undone = ok(restored.undoStep())
    expect(undone.state.players[0]!.fields).toHaveLength(0)
    expect(isCardFlagged(undone.state.players[0]!, id)).toBe(false)
    const after = ok(s.commitSelectionChoice(0, { tile: { row: 0, col: 3 } }))
    expect(after.state.players[0]!.fields.length).toBe(2)
    expect(accept(s, after).interaction).toMatchObject({ request: { farm: { farmType: 'sow' } } })
  }
})

it.each(['F020_IronPlow', 'CWM091_IronPlow'])('does not offer %s after a card plow spends the last winter food', id => {
  const session = createWorkSession({
    options: { enableThroughTheSeasons: true },
    configure: state => {
      state.throughTheSeasons = { startSeason: 'winter', currentSeason: 'winter' }
      const player = state.players[0]!
      player.resources.food = 1
      player.minorPlayed = ['G019_ScrapyardPlow', id]
      player.minorHand = ['A002_ShiftingCultivation']
      player.occupationPlayed = ['A125_Priest']
    },
  })
  onTestFinished(() => session.dispose())
  accept(session, ok(session.takeAction(0, 'farmland')))
  const done = ok(session.commitSelectionChoice(0, { tile: { row: 0, col: 1 } }))
  expect(done.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  expect(done.state.players[0]!.fields).toHaveLength(1)
  expect(isCardFlagged(done.state.players[0]!, id)).toBe(false)
})
