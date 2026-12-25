import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playMinor } from './_helpers/card-regression-session'
import { confirmTurns } from './_helpers/classic-fl'
import { resolveNonSkipChoice } from './_helpers/trigger-select'
import { getStoredResource } from '../../shared/cards/helpers/card-storage'
import { setActiveWorkerCount } from '../../shared/domain/player'
import { goodsOf, ok } from './_helpers/single-card-session'

const id = 'H023_HouseBoat'

it.each(['open', 'occupied', 'empty', 'full family'])('fishing %s', mode => {
  const session = mixedSession(6, (s, p) => {
    p.minorHand = [id]
    p.resources.wood = 2
    if (mode === 'full family') setActiveWorkerCount(p, 5)
    s.actionSpaces.find(a => a.id === 'fishing')!.resources.food = mode === 'empty' ? 0 : 2
  })
  const bought = confirmTurns(session, playMinor(session, id))
  expect(getStoredResource(bought.state.players[0]!, id, 'wood')).toBe(2)
  let r = confirmTurns(session, session.takeAction(1, mode === 'occupied' ? 'fishing' : 'forest'))
  if (mode === 'open') {
    if (r.interaction.stateId !== 'wait') throw Error('no supply option')
    const use = r.interaction.request.options?.find(o => o.sourceCard === id)
    r = use ? session.resolveChoice(0, use.value) : resolveNonSkipChoice(session, r)
    if (r.interaction.stateId === 'wait' && r.interaction.promptKey === 'ui.interactionPlaceFarmerExtra') {
      expect(r.interaction.request.options?.map(o => o.value)).toEqual(['fishing'])
      r = session.resolveChoice(0, 'fishing')
    }
    ok(r)
    expect(goodsOf(r).food).toBe(12)
    expect(r.state.actionSpaces.find(a => a.id === 'fishing')!.takenBy[0]?.workerId).toBe('3')
  } else expect(r.interaction.stateId).toBe('idle')
  expect(getStoredResource(r.state.players[0]!, id, 'wood')).toBe(mode === 'open' ? 1 : 2)
})
