import { describe, expect, it, vi } from 'vitest'
import { authoritativeCommandKey } from '../../contract/authoritative-command'
import type { InteractionCommand, InteractionRequest } from '../../contract/types'
import {
  interactionSubmitChannel,
  projectUnrejectedTiles,
  responseOptionsExhausted,
  waitInteractionInputCommands,
} from '../interaction-command-policy'

type Case = {
  channel: ReturnType<typeof interactionSubmitChannel>
  commands: InteractionCommand[]
}

const cases = {
  choice: { channel: 'resolveChoice', commands: ['resolveChoice'] },
  'animal-reorg': { channel: 'resolveChoice', commands: ['resolveChoice'] },
  'confirm-next-player': { channel: 'resolveChoice', commands: ['resolveChoice'] },
  'confirm-player-switch': { channel: 'resolveChoice', commands: ['resolveChoice'] },
  feed: { channel: 'resolveChoice', commands: ['resolveChoice'] },
  heating: { channel: 'resolveChoice', commands: ['resolveChoice'] },
  'select-trigger': { channel: 'resolveChoice', commands: ['resolveChoice'] },
  'farm-select': { channel: 'commitSelection', commands: ['commitSelection'] },
  selection: { channel: 'commitSelection', commands: ['commitSelection'] },
  'resource-quantity-select': { channel: 'commitSelection', commands: ['commitSelection'] },
  'marketplace-select': { channel: 'commitSelection', commands: ['commitSelection'] },
  'resource-batch-exchange-select': { channel: 'commitSelection', commands: ['commitSelection'] },
  'card-draft': { channel: 'none', commands: [] },
  'solo-hand-selection': { channel: 'none', commands: [] },
  'engine-blocked': { channel: 'none', commands: [] },
} satisfies Record<InteractionRequest['kind'], Case>

describe('interaction command policy', () => {
  it.each(Object.keys(cases) as Array<keyof typeof cases>)('maps %s', (kind) => {
    const { channel, commands } = cases[kind]
    expect(interactionSubmitChannel(kind)).toBe(channel)
    expect(waitInteractionInputCommands(kind)).toEqual(commands)
  })
})

describe('exhausting a response', () => {
  const options = [{ value: 'take', labelKey: 'take' }, { value: 'skip', labelKey: 'skip' }]
  const rejected = options.map(({ value }) => authoritativeCommandKey('choice', 0, { value }))

  it.each(['choice', 'select-trigger'] as const)('requires every enabled %s answer from the responding seat', kind => {
    const request = { kind, options, ownerPlayerId: 'p1' }
    expect(responseOptionsExhausted(request, 0, rejected.slice(0, 1))).toBe(false)
    expect(responseOptionsExhausted(request, 0, rejected)).toBe(true)
    expect(responseOptionsExhausted(request, 1, rejected)).toBe(false)
    expect(responseOptionsExhausted({ ...request, options: [options[0]!, { ...options[1]!, disabled: true }] },
      0, rejected.slice(0, 1))).toBe(true)
  })

  it('does not infer exhaustion for structured, multiple or free-form answers', () => {
    expect(responseOptionsExhausted({ kind: 'choice', options, structuredChoicePrefixes: ['take:'] }, 0, rejected)).toBe(false)
    expect(responseOptionsExhausted({
      kind: 'choice', options, multiSelect: { valuePrefix: 'take', minSelections: 1, maxSelections: 2 },
    }, 0, rejected)).toBe(false)
    expect(responseOptionsExhausted({ kind: 'animal-reorg', zones: [] }, 0, rejected)).toBe(false)
  })

  it('keeps the draft intact and checks batch payment only after every adjacent single has failed', () => {
    const adjacent = { row: 0, col: 0 }
    const other = { row: 1, col: 0 }
    const remote = { row: 0, col: 1 }
    const keys = [authoritativeCommandKey('commitSelection', 0, { rooms: [adjacent] })]
    const farm = { farmType: 'room' as const, selectableTiles: [adjacent, remote, other], maxSelections: 3 }
    const request = { kind: 'farm-select' as const, farm }
    const canAffordMultipleRooms = vi.fn(() => false)
    const checks = { singleRoomTiles: [adjacent, other], canAffordMultipleRooms }
    expect(projectUnrejectedTiles(request, 0, keys)).toBe(request)
    expect(responseOptionsExhausted(request, 0, keys, checks)).toBe(false)
    keys.push(authoritativeCommandKey('commitSelection', 0, { rooms: [other] }))
    expect(responseOptionsExhausted(request, 1, keys, checks)).toBe(false)
    const single = { ...request, farm: { ...farm, maxSelections: 1, selectableTiles: [adjacent, other] } }
    expect(responseOptionsExhausted(single, 0, keys, checks)).toBe(true)
    expect(canAffordMultipleRooms).not.toHaveBeenCalled()

    expect(responseOptionsExhausted(request, 0, keys, checks)).toBe(true)
    expect(canAffordMultipleRooms).toHaveBeenCalledExactlyOnceWith(3)
    canAffordMultipleRooms.mockReturnValue(true)
    expect(responseOptionsExhausted(request, 0, keys, checks)).toBe(false)
  })

  it('does not remove a stable tile that may occur in a larger or special plan', () => {
    const tile = { row: 1, col: 2 }
    const keys = [authoritativeCommandKey('commitSelection', 0, { stables: [tile] })]
    const farm = { farmType: 'stable' as const, selectableTiles: [tile], maxSelections: 1 }
    const single = projectUnrejectedTiles({ kind: 'farm-select', farm }, 0, keys)
    expect(responseOptionsExhausted(single, 0, keys)).toBe(true)
    for (const plan of [{ ...farm, maxSelections: 2 }, { ...farm, specialStablePositions: [tile] }]) {
      const request = { kind: 'farm-select' as const, farm: plan }
      expect(projectUnrejectedTiles(request, 0, keys)).toEqual(request)
      expect(responseOptionsExhausted(request, 0, keys)).toBe(false)
    }
  })
})
