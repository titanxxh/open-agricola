import assert from 'node:assert/strict'
import { describe, expect, it, onTestFinished } from 'vitest'
import { requireActiveCardRegistry } from '../../shared/cards/active-registry'
import type { GameSession } from '../game/authoritative-session'
import { choose } from './_helpers/card-play-lifecycle'
import { assertRejectedUnchanged, getChoiceOptions } from './_helpers/session-assertions'
import { createWorkSession } from './_helpers/session-fixtures'

const villageIdiot = 'B176_VillageIdiot'
const danceFloor = 'D025_WitchesDanceFloor'
const woodPile = 'B004_WoodPile'
const fieldMerchant = 'B103_FieldMerchant'

function openMenu(session: GameSession, actionId: string, injected: string, directSpace?: string) {
  onTestFinished(() => session.dispose())
  session.withCtx(() => {
    const registry = requireActiveCardRegistry('authoritative choice options')
    registry.registerListener({
      id: 'inject-extra-option', actions: [actionId], phases: ['computeArgs'],
      handler: () => ({ extraOptions: [{ value: injected, labelKey: 'ui.yes' }] }),
    })
    if (!directSpace) {
      registry.registerListener({
        id: 'choose-action-after-day-laborer', actions: ['place-farmer'], phases: ['after'], mandatory: true,
        handler: ({ space }) => space.id === 'day-laborer' ? {
          flow: { type: 'xor', children: [
            { type: 'leaf', actionId },
            { type: 'leaf', actionId: 'gain', params: { wood: 1 } },
          ] },
        } : undefined,
      })
    }
  })
  if (directSpace) return session.takeAction(0, directSpace)
  const branches = session.takeAction(0, 'day-laborer')
  const labelKey = actionId === 'occupation' ? 'actions.lessons.name' : `actions.${actionId}.name`
  const branch = getChoiceOptions(branches).find(option => option.labelKey === labelKey)
  assert(branch, JSON.stringify(getChoiceOptions(branches)))
  return choose(session, branches, branch.value)
}

describe('computeArgs cannot append candidates to an action that owns its menu', () => {
  for (const route of ['direct', 'selected branch']) {
    it(`keeps an occupation-granting improvement out of the Village Idiot's menu (${route})`, () => {
      const session = createWorkSession({ seed: 176, options: { playerCount: 5 }, configure(state) {
        state.round = 7
        const player = state.players[0]!
        player.occupationPlayed = [villageIdiot]
        player.minorHand = [danceFloor, woodPile, 'E080_RockGarden']
      } })
      const menu = openMenu(session, 'improvement', danceFloor, route === 'direct' ? 'major-improvement' : undefined)
      const options = getChoiceOptions(menu).map(option => option.value)
      expect(options).toContain(woodPile)
      expect(options).not.toContain(danceFloor)
      assertRejectedUnchanged(session, () => session.resolveChoice(0, danceFloor))
      const bought = choose(session, menu, woodPile)
      expect(bought.state.players[1]!.minorHand).toContain(woodPile)
      expect(bought.state.players[0]!.minorHand).toContain(danceFloor)
    })

    it(`keeps the Village Idiot out of an occupation menu after another occupation was played (${route})`, () => {
      const session = createWorkSession({ seed: 176, options: { playerCount: 5 }, configure(state) {
        const player = state.players[0]!
        player.occupationPlayed = ['B097_Scholar']
        player.occupationHand = [villageIdiot, fieldMerchant, 'B100_Clutterer']
        player.resources.food = 3
      } })
      const menu = openMenu(session, 'occupation', villageIdiot, route === 'direct' ? 'lessons' : undefined)
      const options = getChoiceOptions(menu).map(option => option.value)
      expect(options).toContain(fieldMerchant)
      expect(options).not.toContain(villageIdiot)
      assertRejectedUnchanged(session, () => session.resolveChoice(0, villageIdiot))
      const played = choose(session, menu, fieldMerchant)
      expect(played.state.players[0]!.occupationPlayed).toContain(fieldMerchant)
      expect(played.state.players[0]!.occupationHand).toContain(villageIdiot)
    })
  }

  it('keeps only the base and Wood Slide Hammer renovation targets after selecting the branch', () => {
    const session = createWorkSession({ seed: 13, configure(state) {
      const player = state.players[0]!
      player.minorPlayed = ['C013_WoodSlideHammer']
      player.rooms = 5
      player.roomTiles = [{ row: 0, col: 0 }, { row: 1, col: 0 }, { row: 2, col: 0 }, { row: 0, col: 1 }, { row: 1, col: 1 }]
      Object.assign(player.resources, { clay: 5, stone: 3, reed: 1 })
    } })
    const menu = openMenu(session, 'renovate-house', 'wood')
    expect(getChoiceOptions(menu).map(option => option.value).sort()).toEqual(['clay', 'stone'])
    assertRejectedUnchanged(session, () => session.resolveChoice(0, 'wood'))
    const renovated = choose(session, menu, 'stone')
    expect(renovated.state.players[0]!.houseType).toBe('stone')
    expect(renovated.state.players[0]!.resources).toMatchObject({ clay: 5, stone: 0, reed: 0 })
  })
})
