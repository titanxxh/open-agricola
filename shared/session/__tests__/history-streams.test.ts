import { describe, expect, it } from 'vitest'
import {
  copyHistoryRecordIdentity,
  historyBranch,
  historyStreamKeys,
  materializeHistoryBranch,
  registerRestoredHistoryNode,
} from '../history-streams'

describe('history branch links', () => {
  it.each(historyStreamKeys)('preserves %s order and parent identity across replacements, branches and undo', kind => {
    const state = { players: [] }
    const [first, second, last, replacement] = [{ n: 1 }, { n: 2 }, { n: 3 }, { n: 4 }] as const
    const branch = (...entries: object[]) => {
      const values = kind === 'log' ? entries.reverse() : entries
      const captured = historyBranch(values, kind, state)
      expect(materializeHistoryBranch(captured)).toEqual(values)
      return captured.head!
    }
    const prefix = branch(first, second)
    const original = branch(first, second, last)
    expect(original.previous).toBe(prefix)
    expect(original.length).toBe(3)
    const alternative = branch(first, replacement, last)
    expect(alternative.id).not.toBe(original.id)
    expect(alternative.previous?.previous).toBe(prefix.previous)
    expect(branch(first, second)).toBe(prefix)
    expect(branch(first, second, last)).toBe(original)
    const renamed = branch(first, second, copyHistoryRecordIdentity(last, { n: 5 }))
    expect(renamed.identity).toEqual(original.identity)
    expect(renamed.id).not.toBe(original.id)
    expect(renamed.previous).toBe(prefix)
  })

  it('distinguishes stream roots and restored parent identifiers even when a record is reused', () => {
    const state = { players: [] }
    const entry = { n: 1 }
    const roots = historyStreamKeys.map(kind => historyBranch([entry], kind, state).head!)
    expect(roots.map(root => root.kind)).toEqual(historyStreamKeys)
    const restored = { ...roots[1]!, id: 'events', value: { n: 2 } }
    registerRestoredHistoryNode(restored)
    const child = historyBranch([restored.value, entry], 'events', state).head!
    expect(child.previous).toBe(restored)
    expect(child).not.toBe(roots[1])
    expect(historyBranch([entry], 'events', state).head).toBe(roots[1])
  })
})
