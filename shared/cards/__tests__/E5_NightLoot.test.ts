import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import type { ActionFlow, ActionSpace, GameState, PlayerState } from '../../contract/types'
import { E005_NightLoot_impl } from '../E/E005_NightLoot'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

type Branch = Exclude<ActionFlow, { type: 'leaf' }>
type Leaf = Extract<ActionFlow, { type: 'leaf' }>
type SpaceFixture = Pick<ActionSpace, 'id' | 'gainPerRound' | 'resources'> & { nameKey?: string }

const nightLoot = (actionSpaces: SpaceFixture[]): ActionFlow | undefined =>
  E005_NightLoot_impl.effect.onBuy({ actionSpaces } as unknown as GameState, { id: 'p1' } as PlayerState)

const branch = (flow: ActionFlow | undefined): Branch => {
  if (!flow || flow.type === 'leaf') throw new Error(`expected a branch flow, got ${flow?.type}`)
  return flow
}

const leaf = (flow: ActionFlow): Leaf => {
  if (flow.type !== 'leaf') throw new Error(`expected a leaf flow, got ${flow.type}`)
  return flow
}

describe('E005_NightLoot', () => {
  it('E5 source file does not contain "E33" (no hard coupling)', () => {
    const src = readFileSync(path.resolve(__dirname, '..', 'E', 'E005_NightLoot.ts'), 'utf8')
    expect(src.includes('E33')).toBe(false)
  })

  it('emits XOR of SEQ pairs when ≥2 distinct types available; every leaf is collect with actionContext', () => {
    const flow = nightLoot([
      { id: 'forest', gainPerRound: { wood: 3 }, resources: { wood: 3, clay: 0, reed: 0, stone: 0 } },
      { id: 'clay-pit', gainPerRound: { clay: 1 }, resources: { wood: 0, clay: 2, reed: 0, stone: 0 } },
      { id: 'reed-bank', gainPerRound: { reed: 1 }, resources: { wood: 0, clay: 0, reed: 1, stone: 0 } },
    ])
    expect(flow).toBeDefined()
    expect(flow?.type).toBe('xor')
    const xor = branch(flow)
    expect(xor.optional).toBeFalsy()
    expect(xor.children.length).toBe(3)
    for (const child of xor.children) {
      const seq = branch(child)
      expect(seq.type).toBe('seq')
      expect(seq.children.length).toBe(2)
      for (const node of seq.children.map(leaf)) {
        expect(node.actionId).toBe('collect')
        expect(node.actionContext?.amount).toBe(1)
        expect(['forest', 'clay-pit', 'reed-bank']).toContain(node.actionContext?.targetSpaceId)
      }
      expect(leaf(seq.children[0]!).actionContext?.resource).not.toBe(leaf(seq.children[1]!).actionContext?.resource)
    }
  })

  it('emits single collect leaf when only 1 type available (nb=1, not optional)', () => {
    const flow = nightLoot([
      { id: 'forest', gainPerRound: { wood: 3 }, resources: { wood: 3, clay: 0, reed: 0, stone: 0 } },
    ])
    expect(flow).toBeDefined()
    expect(flow?.type === 'leaf' || flow?.type === 'xor').toBe(true)
    if (flow?.type === 'leaf') {
      expect(flow.actionId).toBe('collect')
      expect(flow.actionContext?.resource).toBe('wood')
    } else if (flow?.type === 'xor') {
      expect(flow.children.length).toBe(1)
      expect(flow.optional).toBeFalsy()
    }
  })

  it('returns undefined when no accumulation space has any building resource', () => {
    const flow = nightLoot([])
    expect(flow).toBeUndefined()
  })

  it('excludes non-accumulation spaces (gainPerRound[type] === 0)', () => {
    const flow = nightLoot([
      { id: 'forest', gainPerRound: { wood: 3 }, resources: { wood: 1, clay: 0, reed: 0, stone: 0 } },
      { id: 'visitor', gainPerRound: {}, resources: { wood: 5, clay: 0, reed: 0, stone: 0 } },
    ])
    if (flow?.type === 'leaf') {
      expect(flow.actionContext?.targetSpaceId).toBe('forest')
    } else if (flow?.type === 'xor') {
      for (const c of flow.children) {
        const first = c.type === 'leaf' ? c : c.children[0]
        const sid = first?.type === 'leaf' ? first.actionContext?.targetSpaceId : undefined
        expect(sid).toBe('forest')
      }
    }
  })

  it('lists all (spaceId, type) options including multiple spaces of same type', () => {
    const flow = nightLoot([
      { id: 'forest', gainPerRound: { wood: 3 }, resources: { wood: 1, clay: 0, reed: 0, stone: 0 } },
      { id: 'forest-extra', gainPerRound: { wood: 1 }, resources: { wood: 1, clay: 0, reed: 0, stone: 0 } },
      { id: 'reed-bank', gainPerRound: { reed: 1 }, resources: { wood: 0, clay: 0, reed: 1, stone: 0 } },
    ])
    expect(flow?.type).toBe('xor')
    const xor = branch(flow)
    expect(xor.children.length).toBe(2)
    const spaceIds = xor.children.flatMap(seq => branch(seq).children.map(l => leaf(l).actionContext?.targetSpaceId))
    expect(spaceIds).toContain('forest')
    expect(spaceIds).toContain('forest-extra')
  })

  it('adds display metadata for each collect leaf so same-resource choices remain distinguishable', () => {
    const flow = nightLoot([
      { id: 'forest', nameKey: 'actions.forest.name', gainPerRound: { wood: 3 }, resources: { wood: 1, clay: 0, reed: 0, stone: 0 } },
      { id: 'forest-extra', nameKey: 'actions.forest-extra.name', gainPerRound: { wood: 1 }, resources: { wood: 1, clay: 0, reed: 0, stone: 0 } },
      { id: 'reed-bank', nameKey: 'actions.reed-bank.name', gainPerRound: { reed: 1 }, resources: { wood: 0, clay: 0, reed: 1, stone: 0 } },
    ])
    expect(flow?.type).toBe('xor')

    const leaves = branch(flow).children.flatMap(seq => branch(seq).children.map(leaf))
    for (const node of leaves) {
      const resource = String(node.actionContext?.resource)
      const spaceId = String(node.actionContext?.targetSpaceId)
      expect(node.choiceLabelKey).toBe('ui.interactionTakeFromSpace')
      expect(node.choiceLabelParams).toEqual({
        resource,
        spaceId,
        spaceName: `actions.${spaceId}.name`,
      })
      expect(node.effectPreview).toEqual({
        kind: 'resourceExchange',
        resourcesGained: { [resource]: 1 },
      })
    }
  })
})
