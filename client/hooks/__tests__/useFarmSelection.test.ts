import { describe, expect, it } from 'vitest'
import * as React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { useFarmSelection } from '../useFarmSelection'
import { isBorderEdge } from '../../../shared/domain/farm'

type Captured = ReturnType<typeof useFarmSelection>

type Box = { value: Captured | null }

type Mode = 'fence' | 'palisade'
type State = {
  pendingFenceEdges: string[]
  pendingPalisadeEdges: string[]
  fencePlacementMode: Mode
}

function applyToggle(state: State, edgeId: string): State {
  const { pendingFenceEdges, pendingPalisadeEdges, fencePlacementMode } = state
  const inFence = pendingFenceEdges.includes(edgeId)
  const inPalisade = pendingPalisadeEdges.includes(edgeId)

  if (fencePlacementMode === 'fence') {
    if (inFence) {
      return { ...state, pendingFenceEdges: pendingFenceEdges.filter((e) => e !== edgeId) }
    }
    if (inPalisade) {
      return {
        ...state,
        pendingPalisadeEdges: pendingPalisadeEdges.filter((e) => e !== edgeId),
        pendingFenceEdges: [...pendingFenceEdges, edgeId],
      }
    }
    return { ...state, pendingFenceEdges: [...pendingFenceEdges, edgeId] }
  }
  if (!isBorderEdge(edgeId)) return state
  if (inPalisade) {
    return { ...state, pendingPalisadeEdges: pendingPalisadeEdges.filter((e) => e !== edgeId) }
  }
  if (inFence) {
    return {
      ...state,
      pendingFenceEdges: pendingFenceEdges.filter((e) => e !== edgeId),
      pendingPalisadeEdges: [...pendingPalisadeEdges, edgeId],
    }
  }
  return { ...state, pendingPalisadeEdges: [...pendingPalisadeEdges, edgeId] }
}

const Harness = ({ box }: { box: Box }) => {
  const result = useFarmSelection()
  Object.assign(box, { value: result })
  return null
}

describe('useFarmSelection — palisade toggle', () => {
  it('starts in fence mode with empty pendings', () => {
    const box: Box = { value: null }
    renderToStaticMarkup(React.createElement(Harness, { box }))
    expect(box.value).not.toBeNull()
    expect(box.value!.pendingFenceEdges).toEqual([])
    expect(box.value!.pendingPalisadeEdges).toEqual([])
    expect(box.value!.fencePlacementMode).toBe('fence')
  })

  it('toggleFenceEdge in fence mode adds to fence pending', () => {
    const s0: State = { pendingFenceEdges: [], pendingPalisadeEdges: [], fencePlacementMode: 'fence' }
    const s1 = applyToggle(s0, 'edge-1')
    expect(s1.pendingFenceEdges).toEqual(['edge-1'])
    expect(s1.pendingPalisadeEdges).toEqual([])
  })

  it('switching mode does NOT clear pending', () => {
    const s0: State = {
      pendingFenceEdges: ['edge-1'],
      pendingPalisadeEdges: ['edge-2'],
      fencePlacementMode: 'fence',
    }
    const s1: State = { ...s0, fencePlacementMode: 'palisade' }
    expect(s1.pendingFenceEdges).toEqual(['edge-1'])
    expect(s1.pendingPalisadeEdges).toEqual(['edge-2'])
  })

  it('clicking border edge in palisade mode that is in fence pending replaces it', () => {
    const s0: State = {
      pendingFenceEdges: ['H-0-0'],
      pendingPalisadeEdges: [],
      fencePlacementMode: 'palisade',
    }
    const s1 = applyToggle(s0, 'H-0-0')
    expect(s1.pendingFenceEdges).toEqual([])
    expect(s1.pendingPalisadeEdges).toEqual(['H-0-0'])
  })

  it('same edge clicked twice in same mode cancels', () => {
    const s0: State = { pendingFenceEdges: [], pendingPalisadeEdges: [], fencePlacementMode: 'fence' }
    const s1 = applyToggle(s0, 'edge-1')
    const s2 = applyToggle(s1, 'edge-1')
    expect(s2.pendingFenceEdges).toEqual([])
    expect(s2.pendingPalisadeEdges).toEqual([])

    const p0: State = { pendingFenceEdges: [], pendingPalisadeEdges: [], fencePlacementMode: 'palisade' }
    const p1 = applyToggle(p0, 'H-0-0')
    const p2 = applyToggle(p1, 'H-0-0')
    expect(p2.pendingFenceEdges).toEqual([])
    expect(p2.pendingPalisadeEdges).toEqual([])
  })
})

describe('useFarmSelection palisade border-only', () => {
  it('ignores internal edge in palisade mode', () => {
    const s0: State = { pendingFenceEdges: [], pendingPalisadeEdges: [], fencePlacementMode: 'palisade' }
    const s1 = applyToggle(s0, 'H-1-1')
    expect(s1.pendingPalisadeEdges).toEqual([])
  })

  it('accepts border edge in palisade mode', () => {
    const s0: State = { pendingFenceEdges: [], pendingPalisadeEdges: [], fencePlacementMode: 'palisade' }
    const s1 = applyToggle(s0, 'H-0-0')
    expect(s1.pendingPalisadeEdges).toEqual(['H-0-0'])
  })

  it('fence mode still accepts internal edge', () => {
    const s0: State = { pendingFenceEdges: [], pendingPalisadeEdges: [], fencePlacementMode: 'fence' }
    const s1 = applyToggle(s0, 'H-1-1')
    expect(s1.pendingFenceEdges).toEqual(['H-1-1'])
  })
})
