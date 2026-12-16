import { describe, expect, it } from 'vitest'
import { createWorkSession, revealRoundSpaces } from './_helpers/session-fixtures'
import { expectWait, resolveNonSkipChoice, resolveSkipChoice } from './_helpers/trigger-select'

const greenhouse = 'B171_GreenhouseBuilder'

const greenhouseSession = (clay: number, wood: number) => createWorkSession({
  options: { playerCount: 5 },
  configure: state => {
    state.currentPlayerIndex = 0
    state.round = 7
    state.roundActionOrder = state.roundActionOrder.map(() => null)
    state.roundActionOrder[0] = 'fencing'
    state.roundActionOrder[5] = 'house-redevelopment'
    const player = state.players[0]!
    player.occupationPlayed = [greenhouse]
    Object.assign(player.resources, { clay, wood, reed: 1 })
  },
})

describe('ordered actions in a selected xor branch', () => {
  it('B171 pays for renovation before offering an improvement after an explicit branch choice', ({ onTestFinished }) => {
    const session = greenhouseSession(6, 4)
    onTestFinished(() => session.dispose())
    const branches = expectWait(session.takeAction(0, greenhouse)).interaction.request.options
    const renovate = branches?.find(option => option.labelKey === 'actions.house-redevelopment.name')
    expect(renovate).toBeDefined()
    const offer = expectWait(session.resolveChoice(0, renovate!.value))
    expect(offer.state.players[0]).toMatchObject({ houseType: 'clay', resources: { clay: 4, reed: 0 } })
    const choices = expectWait(resolveNonSkipChoice(session, offer))
    expect(choices.interaction.request.options?.map(option => option.value)).toContain('Major_Fireplace1')
    const result = session.resolveChoice(0, 'Major_Fireplace1')
    expect(result.ok, result.error).toBe(true)
    expect(result.state.players[0]!.resources.clay).toBe(2)
    expect(result.state.events.filter(event => event.type === 'farm.renovated' || event.type === 'card.played')
      .map(event => event.type)).toEqual(['farm.renovated', 'card.played'])
  })

  it('B171 skips unaffordable fireplaces after automatically selecting renovation with three clay', ({ onTestFinished }) => {
    const session = greenhouseSession(3, 0)
    onTestFinished(() => session.dispose())
    const result = expectWait(session.takeAction(0, greenhouse))
    expect(result.state.players[0]).toMatchObject({ houseType: 'clay', resources: { clay: 1, reed: 0 }, improvements: [] })
    expect(result.interaction.request.kind).toBe('confirm-next-player')
  })

  it('A164 can react to the first E005 collection before the second resource is taken', ({ onTestFinished }) => {
    const session = createWorkSession({
      options: { playerCount: 4 },
      configure: state => {
        state.currentPlayerIndex = 0
        state.availableMajorImprovements = []
        const player = state.players[0]!
        player.occupationPlayed = ['A164_WoodWorker']
        player.minorHand = ['E005_NightLoot']
        player.resources.food = 2
        for (const space of state.actionSpaces) {
          space.resources.wood = space.id === 'forest' ? 2 : 0
          space.resources.clay = space.id === 'clay-pit' ? 2 : 0
          space.resources.reed = 0
          space.resources.stone = 0
        }
        revealRoundSpaces(state, 'major-improvement')
      },
    })
    onTestFinished(() => session.dispose())
    const offer = expectWait(session.takeAction(0, 'major-improvement'))
    expect(offer.interaction.sourceCard).toBe('A164_WoodWorker')
    expect(offer.state.players[0]!.resources).toMatchObject({ wood: 1, clay: 0 })
    const result = expectWait(resolveSkipChoice(session, offer))
    expect(result.state.players[0]!.resources).toMatchObject({ wood: 1, clay: 1 })
    expect(result.interaction.request.kind).toBe('confirm-next-player')
  })
})
