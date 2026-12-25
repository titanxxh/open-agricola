import { createPlayerActionSpaces } from '../../shared/cards/player-action-space'
import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { flOptions } from './_helpers/classic-fl'
import { resolveNonSkipChoice } from './_helpers/trigger-select'
import { endRound, goodsOf, ok } from './_helpers/single-card-session'

const id = 'F145_Miser'

const tiles = [{ row: 0, col: 0 }, { row: 0, col: 1 }]

it.each(['single', 'short', 'two', 'try two'])('room %s', mode => {
  const session = mixedSession(6, (_, p) => {
    p.occupationPlayed = [id]
    Object.assign(p.resources, { wood: mode === 'single' ? 4 : mode === 'short' ? 3 : 10, reed: mode === 'single' ? 1 : 4 })
  })
  let r = session.takeAction(0, 'farm-expansion')
  for (let i = 0; i < 3 && r.interaction.request.kind === 'choice'; i++) {
    const options = flOptions(r)
    const construct = options.find(o => o.value.startsWith('seq-construct'))
    if (mode === 'short') { expect(construct?.disabled ?? true).toBe(true); return }
    r = construct ? session.resolveChoice(0, construct.value) : mode === 'two'
      ? session.resolveChoice(0, options.at(-1)!.value) : resolveNonSkipChoice(session, r)
  }
  if (mode === 'short') {
    expect(session.commitSelectionChoice(0, { rooms: tiles.slice(0, 1) }).ok).toBe(false)
    return
  }
  if (mode === 'try two') expect(session.commitSelectionChoice(0, { rooms: tiles }).ok).toBe(false)
  r = session.commitSelectionChoice(0, { rooms: mode === 'two' ? tiles : tiles.slice(0, 1) })
  ok(r)
  expect(goodsOf(r)).toMatchObject(mode === 'try two' ? { wood: 6, reed: 3 } : { wood: 0, reed: 0 })
})

it('discounts a single room at the action space provided by Hardworking Man', () => {
  const space = 'D127_HardworkingMan'
  const session = mixedSession(6, (state, player, opponent) => {
    player.occupationPlayed = [id, space]
    opponent.rooms = 3
    Object.assign(player.resources, { wood: 4, reed: 1 })
    state.actionSpaces.push(...createPlayerActionSpaces(state))
  })
  let result = ok(session.takeAction(0, space))
  for (let i = 0; i < 4 && result.interaction.request.kind === 'choice'; i++) {
    const options = flOptions(result)
    const build = options.find(option => option.labelKey === 'actions.construct.name' || option.sourceCard === id)
    if (!build) break
    result = ok(session.resolveChoice(0, build.value))
  }
  expect(result.interaction, JSON.stringify(result.interaction)).toMatchObject({ request: { kind: 'farm-select' } })
  result = ok(session.commitSelectionChoice(0, { rooms: tiles.slice(0, 1) }))
  expect(result.state.players[0]!.rooms).toBe(3)
  expect(goodsOf(result)).toMatchObject({ wood: 0, reed: 0 })
})

it('does not discount a construction granted after work without using an action space', () => {
  const session = mixedSession(6, (_, p) => {
    p.occupationPlayed = [id, 'D130_RecreationalCarpenter']
    Object.assign(p.resources, { wood: 4, reed: 1 })
  })
  const result = ok(endRound(session))
  expect(result.state.round).toBe(7)
  expect(result.state.players[0]!.rooms).toBe(2)
  expect(goodsOf(result)).toMatchObject({ wood: 4, reed: 1 })
})
