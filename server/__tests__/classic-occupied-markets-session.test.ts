import { describe, expect, it } from 'vitest'
import { emptyResources } from '../../shared/contract/state-constants'
import { getRoundPersonPlacementOrder, recordRoundPlacement } from '../../shared/cards/helpers/round-placement'
import { setActiveWorkerCount } from '../../shared/domain/player'
import { mixedSession, revealSpace } from './_helpers/classic-mixed-session'
import { sessionOptions } from './_helpers/card-regression-session'
import { resolveNonSkipChoice, resolveTriggerIfPresent } from './_helpers/trigger-select'

const diplomat = 'CWM016_Diplomat'
const cowboy = 'CWM013_Cowboy'
const keys = 'CWM092_Keys'
const master = 'CWM037_MasterStableman'
const market = 'sheep-market'

it.each([true, false])('Part-Time Worker needs a whole accumulation pile, Wooden Draisine=%s', ride => {
  const draisine = 'CFL008_WoodenDraisine'
  const worker = 'D180_PartTimeWorker'
  const session = mixedSession(7, (state, owner) => {
    owner.occupationPlayed = [worker]
    owner.minorPlayed = ride ? [draisine] : []
    state.actionSpaces.find(space => space.id === 'forest')!.resources.wood = 4
    state.actionSpaces.find(space => space.id === 'clay-pit')!.resources.clay = 6
  }, 5)
  let response = session.takeAction(0, 'forest')
  expect(response.ok, response.error).toBe(true)
  if (ride) {
    const option = sessionOptions(response).find(entry => entry.sourceCard === draisine)
    expect(option).toBeDefined()
    response = session.resolveChoice(0, option!.value)
    expect(response.ok, response.error).toBe(true)
    expect(response.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'confirm-next-player' } })
    expect(response.state.players[0]!.resources).toMatchObject({ wood: 2, clay: 4, sheep: 0, boar: 0, cattle: 0 })
    expect(response.state.actionSpaces.find(space => space.id === 'forest')!.resources.wood).toBe(2)
    expect(response.state.actionSpaces.find(space => space.id === 'clay-pit')!.resources.clay).toBe(2)
    return
  }
  response = resolveTriggerIfPresent(session, response, worker)
  expect(response.interaction).toMatchObject({ stateId: 'wait', sourceCard: worker })
  expect(response.state.players[0]!.resources.wood).toBe(4)
})

const setup = (spaceId: string, occupations: string[], sheep = 0, occupied = true) =>
  mixedSession(14, (state, player, opponent) => {
    player.occupationPlayed = occupations
    player.resources.wood = 2
    if (occupations.includes(diplomat)) player.cardStates[diplomat] = { counters: { uses: 1 } }
    if (spaceId === 'farm-expansion') player.minorPlayed = [keys]
    const space = state.actionSpaces.find(space => space.id === spaceId)!
    if (spaceId === market) space.resources.sheep = sheep
    if (occupied) space.takenBy = [{ playerId: opponent.id, workerId: '1' }]
  })

describe('permission for an occupied space', () => {
  it.each([true, false])('lets Spin Doctor place without charging Diplomat, diplomat=%s', withDiplomat => {
    const spinDoctor = 'D151_SpinDoctor'
    const session = mixedSession(14, (state, player, opponent) => {
      player.occupationPlayed = withDiplomat ? [spinDoctor, diplomat] : [spinDoctor]
      if (withDiplomat) player.cardStates[diplomat] = { counters: { uses: 1 } }
      state.actionSpaces.find(space => space.id === 'traveling-players')!.resources.food = 2
      state.actionSpaces.find(space => space.id === 'day-laborer')!.takenBy = [{ playerId: opponent.id, workerId: '1' }]
    }, 4)
    const occupiedChoice = 'allow-occupied:day-laborer'
    let placement = session.takeAction(0, 'traveling-players')
    for (let step = 0; step < 3 && !sessionOptions(placement).some(option => option.value === occupiedChoice); step++) {
      placement = resolveNonSkipChoice(session, placement)
    }
    expect(placement.ok, placement.error).toBe(true)
    const result = session.resolveChoice(0, occupiedChoice)
    expect(result.ok, result.error).toBe(true)
    expect(result.state.players[0]!.resources.food).toBe(14)
    expect(result.state.players[0]!.cardStates[diplomat]?.counters?.uses).toBe(withDiplomat ? 1 : undefined)
  })

  it.each([
    { space: market, cards: [cowboy, diplomat], remaining: 1 },
    { space: 'farm-expansion', cards: [diplomat], remaining: 1 },
    { space: 'day-laborer', cards: [diplomat], remaining: 0 },
  ])('keeps $remaining Diplomat uses after $space', ({ space, cards, remaining }) => {
    const session = setup(space, cards)
    const r = session.takeAction(0, space)
    expect(r.ok, r.error).toBe(true)
    expect(r.state.players[0]!.cardStates[diplomat]?.counters?.uses).toBe(remaining)
    if (space === market) expect(r.state.players[0]!.resources.sheep).toBe(1)
    if (space === 'farm-expansion') expect(session.commitSelectionChoice(0, { stables: [{ row: 0, col: 2 }] }).ok).toBe(true)
    if (space === 'day-laborer') expect(r.state.players[0]!.resources.food).toBe(12)
  })

  it.each([
    { prior: ['forest'], remaining: 0 },
    { prior: ['forest', 'day-laborer'], remaining: 1 },
  ])("checks Mummy's Boy against the placements before this turn, after $prior", ({ prior, remaining }) => {
    const session = mixedSession(14, (state, player, opponent) => {
      player.occupationPlayed = [diplomat, 'A130_MummysBoy']
      player.cardStates[diplomat] = { counters: { uses: 1 } }
      setActiveWorkerCount(player, 3)
      const target = state.actionSpaces.find(space => space.id === 'day-laborer')!
      target.takenBy = [{ playerId: opponent.id, workerId: '1' }]
      prior.forEach((spaceId, i) => {
        const workerId = String(i + 1)
        state.actionSpaces.find(space => space.id === spaceId)!.takenBy.push({ playerId: player.id, workerId })
        recordRoundPlacement(player, spaceId, workerId)
      })
    })
    const result = session.takeAction(0, 'day-laborer')
    expect(result.ok, result.error).toBe(true)
    const player = result.state.players[0]!
    expect(player.resources.food).toBe(12)
    expect(player.cardStates[diplomat]?.counters?.uses).toBe(remaining)
    expect(getRoundPersonPlacementOrder(player)).toEqual([...prior, 'day-laborer'])
  })

  it('does not let Cowboy take the pile on a newly placed second worker', () => {
    const session = mixedSession(14, (state, player, opponent) => {
      player.occupationPlayed = [cowboy, 'A130_MummysBoy']
      state.actionSpaces.find(space => space.id === 'forest')!.takenBy = [{ playerId: player.id, workerId: '1' }]
      recordRoundPlacement(player, 'forest', '1')
      const target = state.actionSpaces.find(space => space.id === market)!
      target.resources.sheep = 2
      target.takenBy = [{ playerId: opponent.id, workerId: '1' }]
    })
    const result = session.takeAction(0, market)
    expect(result.ok, result.error).toBe(true)
    expect(result.state.players[0]!.resources.sheep).toBe(1)
    expect(result.state.actionSpaces.find(space => space.id === market)!.resources.sheep).toBe(2)
  })

  it.each([cowboy, diplomat])('lets the player choose %s when the two permissions give different animals', source => {
    const session = setup(market, [diplomat, cowboy, master], 2)
    const offer = session.takeAction(0, market)
    expect(sessionOptions(offer).map(o => o.sourceCard).sort()).toEqual([cowboy, diplomat])
    expect(sessionOptions(offer).find(o => o.sourceCard === diplomat)?.effectPreview)
      .toMatchObject({ kind: 'resourceExchange', resourcesGained: { sheep: 2 } })
    expect(sessionOptions(offer).find(o => o.sourceCard === cowboy)?.effectPreview)
      .toMatchObject({ kind: 'resourceExchange', resourcesGained: { sheep: 1 } })
    const selected = sessionOptions(offer).find(o => o.sourceCard === source)!
    let result = session.resolveChoice(0, selected.value)
    expect(result.ok, result.error).toBe(true)
    const collect = source === diplomat
    expect(sessionOptions(result).some(o => o.sourceCard === master)).toBe(collect)
    if (collect) result = session.resolveChoice(0, '__skip__')
    expect(result.state.players[0]!.resources.sheep).toBe(collect ? 2 : 1)
    expect(result.state.players[0]!.cardStates[diplomat]?.counters?.uses).toBe(collect ? 0 : 1)
    expect(result.state.actionSpaces.find(s => s.id === market)!.resources.sheep).toBe(collect ? 0 : 2)
  })
})

describe('Master Stableman before collecting animals', () => {
  it.each([
    { first: market, pile: 4 }, { first: market, pile: 3 }, { first: 'forest', pile: 4 },
  ])('uses the number Wooden Draisine takes from $pile sheep when starting at $first', ({ first, pile }) => {
    const draisine = 'CFL008_WoodenDraisine'
    const session = mixedSession(4, (state, player) => {
      player.occupationPlayed = [master]
      player.minorPlayed = [draisine]
      player.resources.wood = 4
      revealSpace(state, market)
      for (const space of state.actionSpaces) space.resources = { ...emptyResources }
      state.actionSpaces.find(space => space.id === market)!.resources.sheep = pile
      state.actionSpaces.find(space => space.id === 'forest')!.resources.wood = 6
    }, 3)
    const offer = session.takeAction(0, first)
    const ride = sessionOptions(offer).find(option => option.sourceCard === draisine)
    expect(ride).toBeDefined()
    let result = session.resolveChoice(0, ride!.value)
    const build = sessionOptions(result).find(option => option.sourceCard === master)
    expect(Boolean(build)).toBe(pile === 4)
    if (build) {
      expect(result.state.players[0]!.resources.sheep).toBe(0)
      const stable = session.resolveChoice(0, build.value)
      expect(stable.ok, stable.error).toBe(true)
      result = session.commitSelectionChoice(0, { stables: [{ row: 0, col: 2 }] })
    }
    const interaction = result.interaction
    if (interaction.stateId === 'wait' && interaction.request.kind === 'animal-reorg') {
      result = session.resolveChoice(0, 'confirm', { zones: interaction.request.zones })
    }
    expect(result.ok, result.error).toBe(true)
    expect(result.state.players[0]!.resources).toMatchObject({ sheep: pile - 2, wood: pile === 4 ? 7 : 8 })
    expect(result.state.actionSpaces.find(space => space.id === market)!.resources.sheep).toBe(2)
  })

  it.each([true, false])('offers the stable only for a real collection, occupied=%s', occupied => {
    const session = setup(market, [cowboy, master], 2, occupied)
    const r = session.takeAction(0, market)
    expect(r.ok, r.error).toBe(true)
    expect(sessionOptions(r).some(o => o.sourceCard === master)).toBe(!occupied)
    if (occupied) {
      expect(r.state.players[0]!.resources.sheep).toBe(1)
      expect(r.state.actionSpaces.find(s => s.id === market)!.resources.sheep).toBe(2)
      return
    }
    resolveNonSkipChoice(session, r)
    const result = session.commitSelectionChoice(0, { stables: [{ row: 0, col: 2 }] })
    expect(result.ok, result.error).toBe(true)
    expect(result.state.players[0]!.resources).toMatchObject({ wood: 1, sheep: 2 })
    expect(result.state.players[0]!.stableTiles).toHaveLength(1)
  })
})
