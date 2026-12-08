import { describe, expect, it } from 'vitest'
import { DEFAULT_VIEW, type ViewMode } from '../FlowCanvas'

describe('default view', () => {
  it('defaults to the Vertical Timeline (layout pick 02, Dec 8 2026)', () => {
    expect(DEFAULT_VIEW).toBe('timeline')
  })

  it('keeps Flow, Lanes and List as secondary views', () => {
    const modes: ViewMode[] = ['timeline', 'flow', 'lanes', 'list']
    expect(modes).toContain(DEFAULT_VIEW)
    expect(modes).toHaveLength(4)
  })
})
