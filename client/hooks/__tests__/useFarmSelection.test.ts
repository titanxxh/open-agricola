// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { act, renderHook } from '@testing-library/react'

import { useFarmSelection } from '../useFarmSelection'

type Mode = 'fence' | 'palisade'

const renderSelection = (mode: Mode = 'fence') => {
  const hook = renderHook(() => useFarmSelection())
  if (mode !== 'fence') act(() => hook.result.current.setFencePlacementMode(mode))
  return hook
}

const toggle = (hook: ReturnType<typeof renderSelection>, edgeId: string) => {
  act(() => hook.result.current.toggleFenceEdge(edgeId))
}

const setMode = (hook: ReturnType<typeof renderSelection>, mode: Mode) => {
  act(() => hook.result.current.setFencePlacementMode(mode))
}

const pendings = (hook: ReturnType<typeof renderSelection>) => ({
  fence: hook.result.current.pendingFenceEdges,
  palisade: hook.result.current.pendingPalisadeEdges,
})

describe('useFarmSelection — palisade toggle', () => {
  it('starts in fence mode with empty pendings', () => {
    const hook = renderSelection()
    expect(pendings(hook)).toEqual({ fence: [], palisade: [] })
    expect(hook.result.current.fencePlacementMode).toBe('fence')
  })

  it('toggleFenceEdge in fence mode adds to fence pending', () => {
    const hook = renderSelection()
    toggle(hook, 'edge-1')
    expect(pendings(hook)).toEqual({ fence: ['edge-1'], palisade: [] })
  })

  it('switching mode does NOT clear pending', () => {
    const hook = renderSelection()
    toggle(hook, 'H-1-1')
    setMode(hook, 'palisade')
    toggle(hook, 'H-0-0')
    expect(pendings(hook)).toEqual({ fence: ['H-1-1'], palisade: ['H-0-0'] })
    setMode(hook, 'fence')
    expect(hook.result.current.fencePlacementMode).toBe('fence')
    expect(pendings(hook)).toEqual({ fence: ['H-1-1'], palisade: ['H-0-0'] })
  })

  it('clicking border edge in palisade mode that is in fence pending replaces it', () => {
    const hook = renderSelection()
    toggle(hook, 'H-0-0')
    setMode(hook, 'palisade')
    toggle(hook, 'H-0-0')
    expect(pendings(hook)).toEqual({ fence: [], palisade: ['H-0-0'] })
  })

  it('clicking an edge in fence mode that is in palisade pending replaces it', () => {
    const hook = renderSelection('palisade')
    toggle(hook, 'H-0-0')
    setMode(hook, 'fence')
    toggle(hook, 'H-0-0')
    expect(pendings(hook)).toEqual({ fence: ['H-0-0'], palisade: [] })
  })

  it('same edge clicked twice in same mode cancels', () => {
    const fence = renderSelection()
    toggle(fence, 'edge-1')
    toggle(fence, 'edge-1')
    expect(pendings(fence)).toEqual({ fence: [], palisade: [] })

    const palisade = renderSelection('palisade')
    toggle(palisade, 'H-0-0')
    toggle(palisade, 'H-0-0')
    expect(pendings(palisade)).toEqual({ fence: [], palisade: [] })
  })
})

describe('useFarmSelection palisade border-only', () => {
  it('ignores internal edge in palisade mode', () => {
    const hook = renderSelection('palisade')
    toggle(hook, 'H-1-1')
    expect(pendings(hook)).toEqual({ fence: [], palisade: [] })
  })

  it('accepts border edge in palisade mode', () => {
    const hook = renderSelection('palisade')
    toggle(hook, 'H-0-0')
    expect(pendings(hook)).toEqual({ fence: [], palisade: ['H-0-0'] })
  })

  it('fence mode still accepts internal edge', () => {
    const hook = renderSelection()
    toggle(hook, 'H-1-1')
    expect(pendings(hook)).toEqual({ fence: ['H-1-1'], palisade: [] })
  })
})
