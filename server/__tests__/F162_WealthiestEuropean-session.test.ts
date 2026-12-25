import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { faceDownOccupationId } from '../../shared/cards/helpers/cards-in-play'
import { playOccupation, sessionOptions } from './_helpers/card-regression-session'
import { goodsOf, ok } from './_helpers/single-card-session'

const id = 'F162_WealthiestEuropean'

it.each([[14, 0], [1, 0], [6, 1], [3, 0]])('first occupation in round %i with %i face down', (round, hidden) => {
  const session = mixedSession(round, (_, p) => {
    p.occupationHand = [id]
    if (hidden) p.extraOccupationsFromCards.push(faceDownOccupationId('CFL047_FarmLawyer', 1))
  })
  let r = playOccupation(session, id)
  expect(r.state.players[0]!.occupationPlayed).toContain(id)
  const total = hidden ? 0 : round - 1
  for (let n = 0; n < total; n++) {
    const options = sessionOptions(r)
    expect(options).toHaveLength(4)
    const choice = options.find(o => o.effectPreview?.resourcesGained?.[round === 3 && n ? 'reed' : 'wood'])
    r = session.resolveChoice(0, choice!.value)
    ok(r)
  }
  expect(r.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  expect(goodsOf(r)).toMatchObject({ wood: round === 3 ? 1 : total, reed: round === 3 ? 1 : 0 })
})
