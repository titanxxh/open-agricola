import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { activeWorkers, setActiveWorkerCount, setWorkersAtHome } from '../../shared/domain/player'
import { createPlayerActionSpaces } from '../../shared/cards/player-action-space'
import { revealRoundSpaces } from './_helpers/session-fixtures'
import { cardSession, disposeCardSessions, offers, offersCard, stock } from './_helpers/single-card-session'

afterEach(disposeCardSessions)

const kind = (r: SessionResponse) => r.interaction.stateId === 'wait' ? r.interaction.request.kind : r.interaction.stateId
const make = (players: number, round: number, configure: (st: GameState, p: PlayerState) => void) =>
  cardSession({ players, round }, (p, st) => {
    st.currentPlayerIndex = 0
    for (const player of st.players) player.pastures = []
    configure(st, p)
  })
const acceptCard = (s: GameSession, r: SessionResponse, card: string) => {
  let cur = r
  for (let i = 0; i < 4 && cur.ok && cur.interaction.stateId === 'wait' && kind(cur) !== 'farm-select'; i++) {
    const options = cur.interaction.request.options ?? []
    const opt = options.find(o => o.value === card || o.sourceCard === card) ?? (cur.interaction.sourceCard === card ? options.find(o => !o.value.startsWith('__')) : undefined)
    if (!opt) break
    cur = s.resolveChoice(cur.interaction.playerIndex, opt.value)
  }
  return cur
}

describe('B017_ForestPlow offers its plow only when the plow can start', () => {
  const fullFarm = (p: PlayerState) => {
    p.fields = []
    for (let row = 0; row < 3; row++) for (let col = 0; col < 5; col++) if (!(col === 0 && row > 0)) p.fields.push({ row, col, stacks: [] })
  }

  it('a full farm gets no offer and keeps the wood', () => {
    const s = make(2, 5, (st, p) => { p.minorPlayed = ['B017_ForestPlow']; fullFarm(p); stock(st, 'forest', { wood: 3 }) })
    const r = s.takeAction(0, 'forest')
    expect(r.ok).toBe(true)
    expect(offersCard(r, 'B017_ForestPlow')).toBe(false)
    expect(r.state.players[0]!.resources.wood).toBe(3)
  })

  it('an open farm gets the offer and plows after returning 2 wood', () => {
    const s = make(2, 5, (st, p) => { p.minorPlayed = ['B017_ForestPlow']; stock(st, 'forest', { wood: 3 }) })
    const offer = s.takeAction(0, 'forest')
    expect(offersCard(offer, 'B017_ForestPlow')).toBe(true)
    const pending = acceptCard(s, offer, 'B017_ForestPlow')
    expect(kind(pending)).toBe('farm-select')
    const r = s.commitSelectionChoice(0, { tile: { row: 0, col: 2 } })
    expect(r.ok, r.ok ? '' : r.error).toBe(true)
    expect(r.state.players[0]!.fields).toHaveLength(1)
    expect(r.state.players[0]!.resources.wood).toBe(1)
    expect(r.state.actionSpaces.find(a => a.id === 'forest')!.resources.wood).toBe(2)
  })

  it.each([[0, false], [1, true]])('with C037_DwellingMound and %i food the offer is %s', (food, offered) => {
    const s = make(2, 5, (st, p) => { p.minorPlayed = ['B017_ForestPlow', 'C037_DwellingMound']; p.resources.food = food; stock(st, 'forest', { wood: 3 }) })
    const offer = s.takeAction(0, 'forest')
    expect(offersCard(offer, 'B017_ForestPlow')).toBe(offered)
    if (!offered) return
    const pending = acceptCard(s, offer, 'B017_ForestPlow')
    expect(kind(pending)).toBe('farm-select')
    const r = s.commitSelectionChoice(0, { tile: { row: 0, col: 2 } })
    expect(r.ok, r.ok ? '' : r.error).toBe(true)
    expect(r.state.players[0]!.resources.food).toBe(0)
  })
})

describe('B028_ForestryStudies offers its occupation only when one can be played', () => {
  it('an empty occupation hand gets no offer and keeps the wood', () => {
    const s = make(2, 5, (st, p) => { p.minorPlayed = ['B028_ForestryStudies']; stock(st, 'forest', { wood: 3 }) })
    s.state.players[0]!.occupationHand = []
    s.loadState(s.state)
    expect(s.state.players[0]!.occupationHand).toEqual([])
    const r = s.takeAction(0, 'forest')
    expect(r.ok).toBe(true)
    expect(offersCard(r, 'B028_ForestryStudies')).toBe(false)
    expect(r.state.players[0]!.resources.wood).toBe(3)
  })

  it('an occupation in hand gets the offer and is played after returning 2 wood', () => {
    const s = make(2, 5, (st, p) => { p.minorPlayed = ['B028_ForestryStudies']; p.occupationHand = ['A125_Priest']; stock(st, 'forest', { wood: 3 }) })
    const offer = s.takeAction(0, 'forest')
    expect(offersCard(offer, 'B028_ForestryStudies')).toBe(true)
    const r = acceptCard(s, offer, 'B028_ForestryStudies')
    const played = r.state.players[0]!.occupationPlayed.includes('A125_Priest') ? r : s.resolveChoice(0, 'A125_Priest')
    expect(played.ok, played.ok ? '' : played.error).toBe(true)
    expect(played.state.players[0]!.occupationPlayed).toContain('A125_Priest')
    expect(played.state.players[0]!.resources.wood).toBe(1)
    expect(played.state.actionSpaces.find(a => a.id === 'forest')!.resources.wood).toBe(2)
  })

  it('a forest holding 1 wood with 1 old wood still pays the 2 wood fee', () => {
    const s = make(2, 5, (st, p) => { p.minorPlayed = ['B028_ForestryStudies']; p.occupationHand = ['A125_Priest']; p.resources.wood = 1; stock(st, 'forest', { wood: 1 }) })
    expect(offersCard(s.takeAction(0, 'forest'), 'B028_ForestryStudies')).toBe(true)
  })

  it('1 wood in total gets no offer', () => {
    const s = make(2, 5, (st, p) => { p.minorPlayed = ['B028_ForestryStudies']; p.occupationHand = ['A125_Priest']; stock(st, 'forest', { wood: 1 }) })
    expect(offersCard(s.takeAction(0, 'forest'), 'B028_ForestryStudies')).toBe(false)
  })
})

describe('B127_Seducer offers Family Growth only when a person is left in the supply', () => {
  const playSeducer = (family: number) => {
    const s = make(3, 6, (st, p) => {
      setActiveWorkerCount(p, family); p.workers.forEach(w => { w.isNewborn = false }); setWorkersAtHome(st, p, 2)
      p.occupationHand = ['B127_Seducer', '__test_placeholder__']
      Object.assign(p.resources, { stone: 1, grain: 1, vegetable: 1, sheep: 1, food: 10 })
      p.houseAnimals = { '2-0': 'sheep' }
    })
    let r = s.takeAction(0, 'lessons')
    for (let i = 0; i < 4 && r.ok && !r.state.players[0]!.occupationPlayed.includes('B127_Seducer'); i++) {
      const opt = offers(r).find(o => o.value === 'B127_Seducer') ?? offers(r).find(o => !o.value.startsWith('__'))
      if (!opt) break
      r = s.resolveChoice(0, opt.value)
    }
    expect(r.state.players[0]!.occupationPlayed).toContain('B127_Seducer')
    return { s, r }
  }

  it('five family members get no offer and keep the goods', () => {
    const { r } = playSeducer(5)
    expect(offersCard(r, 'B127_Seducer')).toBe(false)
    expect(kind(r)).not.toBe('engine-blocked')
    const { stone, grain, vegetable, sheep } = r.state.players[0]!.resources
    expect({ stone, grain, vegetable, sheep }).toEqual({ stone: 1, grain: 1, vegetable: 1, sheep: 1 })
  })

  it('three family members get the offer and grow the family', () => {
    const { s, r } = playSeducer(3)
    expect(offersCard(r, 'B127_Seducer')).toBe(true)
    const grown = acceptCard(s, r, 'B127_Seducer')
    expect(grown.ok, grown.ok ? '' : grown.error).toBe(true)
    expect(kind(grown)).not.toBe('engine-blocked')
    expect(activeWorkers(grown.state.players[0]!)).toHaveLength(4)
  })
})

describe('B171_GreenhouseBuilder opens only when a branch can start', () => {
  const hide = (st: GameState, spaceId: string) => {
    const index = st.roundActionOrder.indexOf(spaceId)
    if (index < 0 || index >= st.round) return
    const later = st.roundActionOrder.findIndex((id, slot) => slot >= st.round && id !== 'vegetable-seeds')
    st.roundActionOrder[index] = st.roundActionOrder[later]!
    st.roundActionOrder[later] = spaceId
  }
  const greenhouse = (reveal: string[], goods: Partial<PlayerState['resources']>) => make(5, 6, (st, p) => {
    p.occupationPlayed = ['B171_GreenhouseBuilder']
    Object.assign(p.resources, goods)
    for (const space of createPlayerActionSpaces(st)) if (!st.actionSpaces.some(a => a.id === space.id)) st.actionSpaces.push(space)
    for (const id of ['fencing', 'house-redevelopment', 'vegetable-seeds']) if (!reveal.includes(id)) hide(st, id)
    revealRoundSpaces(st, ...reveal)
    const revealed = st.roundActionOrder.slice(0, st.round)
    for (const id of ['fencing', 'house-redevelopment', 'vegetable-seeds']) expect(revealed.includes(id)).toBe(reveal.includes(id))
  })

  it('no branch that can start leaves the space unavailable', () => {
    const s = greenhouse(['fencing', 'house-redevelopment'], {})
    expect(s.getActionAvailability(0)['B171_GreenhouseBuilder']).toBe(false)
    const r = s.takeAction(0, 'B171_GreenhouseBuilder')
    expect(r.ok).toBe(false)
    expect(s.state.actionSpaces.find(a => a.id === 'B171_GreenhouseBuilder')!.takenBy).toHaveLength(0)
  })

  it('only House Redevelopment can start, so the space opens and renovates', () => {
    const s = greenhouse(['fencing', 'house-redevelopment'], { clay: 2, reed: 1 })
    expect(s.getActionAvailability(0)['house-redevelopment']).toBe(true)
    expect(s.getActionAvailability(0)['B171_GreenhouseBuilder']).toBe(true)
    let r = s.takeAction(0, 'B171_GreenhouseBuilder')
    for (let i = 0; i < 4 && r.ok && r.interaction.stateId === 'wait' && kind(r) === 'choice' && r.state.players[0]!.houseType === 'wood'; i++) {
      const opt = offers(r).find(o => !o.value.startsWith('__'))
      if (!opt) break
      r = s.resolveChoice(0, opt.value)
    }
    expect(r.ok, r.ok ? '' : r.error).toBe(true)
    expect(kind(r)).not.toBe('engine-blocked')
    expect(r.state.players[0]!.houseType).toBe('clay')
  })

  it('House Redevelopment not yet revealed stays closed even with the goods', () => {
    const s = greenhouse(['fencing'], { clay: 2, reed: 1 })
    expect(s.getActionAvailability(0)['B171_GreenhouseBuilder']).toBe(false)
  })

  it('Fencing that can start opens the space without renovation goods', () => {
    const s = greenhouse(['fencing', 'house-redevelopment'], { wood: 4 })
    expect(s.getActionAvailability(0)['B171_GreenhouseBuilder']).toBe(true)
  })
})
