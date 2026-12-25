import { afterEach, expect, it } from 'vitest'
import { revealRoundSpaces } from './_helpers/session-fixtures'
import { cardSession, disposeCardSessions } from './_helpers/single-card-session'

afterEach(disposeCardSessions)

it.each(['farm-expansion', 'wish-children', 'farmland'])('H151 opponent on %s', spaceId => {
  const s = cardSession({ round: 10 }, (player, state) => {
    player.pastures = []

    player.occupationPlayed = ['H151_HeadOfTheFamily']
    player.rooms = 3
    player.roomTiles.push({ row: 0, col: 0 })
    Object.assign(player.resources, { wood: 5, reed: 2 })
    revealRoundSpaces(state, 'wish-children')
    state.actionSpaces.find(x => x.id === spaceId)!.takenBy = [{ playerId: 'p2', workerId: '1' }]
  })
  const r = s.takeAction(0, spaceId)
  expect(r.ok, r.error).toBe(spaceId !== 'farmland')
  expect(r.state.actionSpaces.find(x => x.id === spaceId)!.takenBy).toHaveLength(
    spaceId === 'farmland' ? 1 : spaceId === 'wish-children' ? 3 : 2,
  )
})

it.each([0, 1])('H151 occupied owner-only dynamic building space, owner %i', owner => {
  const id = 'D127_HardworkingMan'
  const s = cardSession({ round: 10 }, (player, state) => {
    player.pastures = []

    player.occupationPlayed = ['H151_HeadOfTheFamily']
    state.players[owner]!.occupationPlayed.push(id)
    state.players[1]!.rooms = 3
    state.players[1]!.roomTiles.push({ row: 0, col: 0 })
    Object.assign(player.resources, { wood: 5, reed: 2 })
  })
  const st = s.getState().state
  st.actionSpaces.find(x => x.id === id)!.takenBy = [{ playerId: 'p2', workerId: '1' }]
  s.loadState(st)
  const r = s.takeAction(0, id)
  expect(r.ok, r.error).toBe(owner === 0)
})
