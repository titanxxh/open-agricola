import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { loadTestCardImpls } from './_helpers/session-fixtures'
import { confirmTurns, flOptions } from './_helpers/classic-fl'
import { chooseSupplyWorkerTurn } from './_helpers/supply-worker-turn'
import { goodsOf, ok } from './_helpers/single-card-session'

const id = 'H093_HunterAndGatherer'

it.each(['accept', 'decline', 'no food', 'ordinary', 'recalled'])('next turn %s', mode => {
  const session = mixedSession(6, (s, p, q) => {
    p.occupationPlayed = [id]
    q.occupationPlayed = ['fixture']
    if (mode === 'no food') p.resources.food = 0
    s.actionSpaces.find(a => a.id === (mode === 'ordinary' ? 'grain-seeds' : 'clay-pit'))!.takenBy.push({ playerId: p.id, workerId: '1' })
    s.actionSpaces.find(a => a.id === 'forest')!.resources.wood = 2
  })
  loadTestCardImpls(session, { fixture: { listeners: [{
    id: 'recall', cardIds: ['fixture'], actionSpaces: ['day-laborer'], phases: ['after'],
    handler: ({ state }) => mode !== 'recalled' ? undefined : { sourceCard: 'fixture', flow: {
      type: 'leaf', sourceCard: 'fixture', actionId: 'recall-placed-worker', targetPlayerId: state.players[0]!.id,
      params: { workerId: '1', noOpIfMissing: true },
    } },
  }] } })
  confirmTurns(session, session.takeAction(0, 'forest'))
  expect(session.state.currentPlayerIndex).toBe(1)
  const r = confirmTurns(session, session.takeAction(1, 'day-laborer'))
  ok(r)
  if (mode === 'accept') {
    chooseSupplyWorkerTurn(session, id)
    const placed = session.resolveChoice(0, 'grain-seeds')
    ok(placed)
    expect(goodsOf(placed)).toMatchObject({ food: 9, grain: 1 })
    expect(placed.state.players[0]!.workers.filter(w => w.isActive)).toHaveLength(2)
  } else if (mode === 'decline') {
    const declined = session.resolveChoice(0, flOptions(r).find(o => o.labelKey === 'ui.interactionDecline')!.value)
    ok(declined)
    expect(declined.state.players[0]!.cardStates[id]?.flagged).toBe(true)
    expect(goodsOf(declined).food).toBe(10)
  } else {
    expect(r.interaction.stateId).toBe('idle')
    expect(r.state.currentPlayerIndex).toBe(Number(mode !== 'recalled'))
    expect(goodsOf(r).food).toBe(mode === 'no food' ? 0 : 10)
  }
})
