import { describe, it, expect } from 'vitest'

describe('Phase 0: Foundation', () => {
  it('should have TypeScript configured', () => {
    const value: string = 'aria'
    expect(value).toBe('aria')
  })

  it('should support path aliases', async () => {
    const { AriaPhase } = await import('@/types/index') as { AriaPhase: unknown }
    // Type-only export, just verify the module resolves
    expect(true).toBe(true)
  })
})
