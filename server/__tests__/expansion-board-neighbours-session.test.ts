import { afterEach, describe, expect, it, onTestFinished } from 'vitest'
import { addWorkerRef, findActionSpaceById } from '../../shared/domain/space'
import { createIrrigationGame } from './_helpers/irrigation-fixtures'
import { cardSession, disposeCardSessions, endRound, goodsOf, occupy, ok, use, waiting } from './_helpers/single-card-session'
import { resolveTriggerIfPresent } from './_helpers/trigger-select'

const LEGWORKER = 'C117_Legworker'
const NECKLACE = 'F051_Necklace'
const PICKAXE = 'F019_GroundPickaxePlow'
const BANKER = 'G146_Banker'
const RECLUSE = 'CFL055_Recluse'

afterEach(disposeCardSessions)

describe('neighbours on the Farmers of the Moor board', () => {
  it.each([
    { players: 2, person: 'farm-expansion', used: 'moor-infirmary', wood: 1 },
    { players: 2, person: 'farmland', used: 'moor-infirmary', wood: 0 },
    { players: 3, person: 'lessons-3', used: 'moor-infirmary', wood: 1 },
    { players: 3, person: 'moor-infirmary', used: 'day-laborer', wood: 1 },
    { players: 3, person: 'forest', used: 'moor-infirmary', wood: 0 },
  ])('$players players: a person on $person and $used give C117 $wood wood', ({ players, person, used, wood }) => {
    const session = cardSession({ players, moor: true }, (player, state) => {
      player.occupationPlayed = [LEGWORKER]
      occupy(state, 0, person)
    })
    expect(goodsOf(use(session, used)).wood).toBe(wood)
  })

  it.each([{ moor: true, wood: 0 }, { moor: false, wood: 1 }])(
    'separates Grove from Meeting Place only with the board in between ($moor)', ({ moor, wood }) => {
      const session = cardSession({ players: 3, moor }, (player, state) => {
        player.occupationPlayed = [LEGWORKER]
        occupy(state, 0, 'grove')
      })
      expect(goodsOf(use(session, 'meeting-place')).wood).toBe(wood)
    },
  )

  it.each([
    { spaces: ['moor-infirmary', 'day-laborer'], food: 1 },
    { spaces: ['moor-infirmary', 'moor-infirmary'], food: 0 },
    { spaces: ['hollow', 'farmland'], food: 0 },
  ])('gives F051 $food food for people on $spaces', ({ spaces, food }) => {
    const session = cardSession({ players: 3, round: 2, moor: true }, (player, state) => {
      player.minorPlayed = [NECKLACE]
      spaces.forEach((id, index) => addWorkerRef(findActionSpaceById(state, id)!, player.id, player.workers[index]!.id))
    })
    expect(goodsOf(endRound(session)).food).toBe(food)
  })

  it('lets F019 leave wood on the Infirmary for the next person there', () => {
    const session = cardSession({ players: 3, moor: true }, player => {
      player.minorPlayed = [PICKAXE]
      player.resources.wood = 1
      player.farmTerrain = []
    })
    ok(session.takeAction(0, 'farmland'))
    let response = ok(session.commitSelectionChoice(0, { tile: { row: 0, col: 1 } }))
    response = ok(resolveTriggerIfPresent(session, response, PICKAXE))
    const infirmary = waiting(response).request.options!.find(option => option.labelKey === 'actions.moor-infirmary.name')
    expect(infirmary).toBeDefined()
    ok(session.resolveChoice(0, infirmary!.value))
    response = ok(session.commitSelectionChoice(0, { tile: { row: 0, col: 2 } }))
    expect(goodsOf(response).wood).toBe(0)
    expect(findActionSpaceById(response.state, 'moor-infirmary')!.resources.wood).toBe(1)
    ok(session.resolveChoice(0, 'confirm'))
    response = use(session, 'moor-infirmary', 1)
    expect(goodsOf(response, 1)).toMatchObject({ food: 1, wood: 1 })
    expect(findActionSpaceById(response.state, 'moor-infirmary')!.resources.wood).toBe(0)
  })

  it('moves the token of G146 to the Infirmary but not past it', () => {
    let options: string[] = []
    const session = cardSession({ players: 3, round: 2, moor: true }, player => {
      player.occupationPlayed = [BANKER]
      player.cardStates[BANKER] = { extraData: { space: 'farmland' } }
    })
    endRound(session, ({ playerIndex, request }) => {
      options = request.options!.map(option => option.value)
      return session.resolveChoice(playerIndex, 'moor-infirmary')
    })
    expect(options).toContain('moor-infirmary')
    expect(options).not.toContain('hollow')
  })

  it.each([{ shared: false, food: 1 }, { shared: true, food: 0 }])(
    'counts the Infirmary as a column for CFL055 (shared: $shared)', ({ shared, food }) => {
      const session = cardSession({ players: 4, round: 2, moor: true }, (player, state) => {
        player.occupationPlayed = [RECLUSE]
        occupy(state, 0, 'moor-infirmary')
        if (shared) occupy(state, 1, 'moor-infirmary')
      })
      expect(goodsOf(endRound(session)).food).toBe(food)
    },
  )
})

describe('neighbours on the Irrigation board', () => {
  it.each([
    { person: 'fruit-utilization', wood: 1 },
    { person: 'irrigation', wood: 0 },
  ])('a person on $person gives C117 $wood wood at Day Laborer', ({ person, wood }) => {
    const session = createIrrigationGame((state, player) => {
      player.occupationPlayed = [LEGWORKER]
      player.resources.wood = 0
      occupy(state, 0, person)
    })
    onTestFinished(() => session.dispose())
    expect(goodsOf(use(session, 'day-laborer')).wood).toBe(wood)
  })
})
