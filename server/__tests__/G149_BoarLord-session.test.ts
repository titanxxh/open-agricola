import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { buildHostedCardAnimalZoneId } from '../../shared/domain/animal-zones'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { resolveNonSkipChoice } from './_helpers/trigger-select'

const id = 'G149_BoarLord'

it.each(['owner', 'host', 'tie', 'none'])('at harvest counts boar for %s', mode => {
  const session = mixedSession(4, (state, p, q) => {
    p.occupationPlayed = [id]
    const owner = mode === 'owner' ? p : q
    const host = mode === 'owner' ? q : p
    if (mode === 'tie') {
      p.resources.boar = q.resources.boar = 1
      p.houseAnimals = { '1-0': 'boar' }
      q.houseAnimals = { '1-0': 'boar' }
    } else if (mode !== 'none') {
      owner.resources.boar = 1
      const night = 'M033_NightPasture'
      host.minorPlayed = [night]
      host.cardStates[night] = { extraData: { animalCountsByZone: {
        [buildHostedCardAnimalZoneId(night, host.id, owner.id)]: { animalCounts: { boar: 1 }, animalOwnerPlayerId: owner.id },
      } } }
    }
    for (const person of state.players) markAllWorkersUsed(state, person)
  })
  const r = autoAdvanceRoundEnd(session, { onChoice: i => {
    expect(session.state.round).toBe(4)
    expect(session.state.players[0]!.resources.food).toBe(10)
    return i.request.kind === 'farm-select' ? session.commitSelectionChoice(0, { tile: { row: 0, col: 2 } })
      : resolveNonSkipChoice(session, session.getState())
  } })
  expect(r.state.players[0]!.fields).toHaveLength(Number(mode === 'owner'))
})
