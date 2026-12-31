import { expect, it, onTestFinished } from 'vitest'
import { createWorkSession } from './_helpers/session-fixtures'
import { accept, ok, stock, use } from './_helpers/single-card-session'
import { orderReactionsManually, resolveSkipChoice, resolveTriggerIfPresent } from './_helpers/trigger-select'
import { sessionOptions } from './_helpers/card-regression-session'

const lasso = 'B024_Lasso'
const doctor = 'D151_SpinDoctor'

const setup = (card: string, zone: 'minorPlayed' | 'occupationPlayed', extra?: string) => {
  const session = createWorkSession({
    seed: 77,
    options: { playerCount: card === 'C102_TreeGuard' ? 2 : 4 },
    configure: state => {
      state.round = 9
      orderReactionsManually(state)
      const player = state.players[0]!
      player[zone].push(card)
      if (extra === lasso) player.minorPlayed.push(lasso)
      if (extra === doctor) player.occupationPlayed.push(doctor)
      player.occupationHand = ['A125_Priest']
      Object.assign(player.resources, { food: 6, stone: 1, clay: 2 })
      stock(state, 'sheep-market', { sheep: 1 })
      stock(state, 'forest', { wood: 5 })
      stock(state, 'clay-pit', { clay: 2 })
      stock(state, 'western-quarry', { stone: 1 })
      stock(state, 'reed-bank', { reed: 2 })
      if (state.players.length === 4) stock(state, 'traveling-players', { food: 1 })
    },
  })
  onTestFinished(() => session.dispose())
  return session
}

it.each([
  ['A056_Basket', 'minorPlayed', doctor, 'forest', 'wood', 2],
  ['A108_MushroomCollector', 'occupationPlayed', doctor, 'forest', 'wood', 1],
  ['B017_ForestPlow', 'minorPlayed', doctor, 'forest', 'wood', 2],
  ['B028_ForestryStudies', 'minorPlayed', doctor, 'forest', 'wood', 2],
  ['C036_ClayDeposit', 'minorPlayed', doctor, 'clay-pit', 'clay', 1],
  ['C102_TreeGuard', 'occupationPlayed', lasso, 'forest', 'wood', 4],
  ['C114_SoilScientist', 'occupationPlayed', doctor, 'clay-pit', 'stone', 1],
  ['C114_SoilScientist', 'occupationPlayed', doctor, 'western-quarry', 'clay', 2],
  ['D019_PulverizerPlow', 'minorPlayed', doctor, 'clay-pit', 'clay', 1],
  ['D068_SmallBasket', 'minorPlayed', doctor, 'reed-bank', 'reed', 1],
  ['E015_NailBasket', 'minorPlayed', doctor, 'forest', 'stone', 1],
  ['G119_TimberWorker', 'occupationPlayed', doctor, 'forest', 'food', 1],
  ['H155_Storyteller', 'occupationPlayed', lasso, 'traveling-players', 'food', 1],
  ['CFL054_ChansonSinger', 'occupationPlayed', lasso, 'traveling-players', 'food', 1],
  ['CWM055_WoodWorker', 'occupationPlayed', doctor, 'forest', 'food', 1],
] as const)('%s in %s after %s returns goods to %s', (card, zone, extra, target, good, amount) => {
  const session = setup(card, zone, extra)
  const first = extra === lasso ? 'sheep-market' : 'traveling-players'
  const trigger = resolveTriggerIfPresent(session, use(session, first), extra)
  const placement = accept(session, trigger)
  expect(sessionOptions(placement).map(option => option.value)).toContain(target)
  const offer = resolveTriggerIfPresent(session, ok(session.resolveChoice(0, target)), card)
  const option = sessionOptions(offer).find(entry => entry.value !== '__skip__')
  expect(option?.effectPreview).toMatchObject({
    kind: 'resourceMovement', resources: { [good]: amount }, to: { kind: 'actionSpace', spaceId: target },
  })
  const returned = accept(session, offer)
  const result = card === 'G119_TimberWorker' || card === 'CWM055_WoodWorker'
    ? ok(resolveSkipChoice(session, returned))
    : returned
  expect(result.state.actionSpaces.find(space => space.id === first)!.resources[good] ?? 0).toBe(0)
  expect(result.state.actionSpaces.find(space => space.id === target)!.resources[good]).toBe(amount)
  expect(result.state.events).toContainEqual(expect.objectContaining({
    type: 'resource.moved', sourceCardId: card, reason: 'return', resources: { [good]: amount },
    to: { kind: 'actionSpace', spaceId: target },
  }))
})

it.each([true, false])('Tree Guard on the first placement, accept = %s', take => {
  const session = setup('C102_TreeGuard', 'occupationPlayed')
  const offer = use(session, 'forest')
  const result = take ? accept(session, offer) : ok(session.resolveChoice(0, '__skip__'))
  expect(result.state.actionSpaces.find(space => space.id === 'forest')!.resources.wood).toBe(take ? 4 : 0)
  expect(result.state.players[0]!.resources.wood).toBe(take ? 1 : 5)
})
