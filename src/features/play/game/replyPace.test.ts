import { describe, expect, it, vi } from 'vitest'
import { replyAllowance, replyBefore, samplePause, STOCKFISH_PAUSE } from './replyPace'

describe('Stockfish reply rhythm', () => {
  it('ranges from 600ms to 1350ms and saves time in a flag race', () => {
    expect(samplePause(0, undefined, 1, STOCKFISH_PAUSE)).toBe(600)
    expect(samplePause(0.5, undefined, 1, STOCKFISH_PAUSE)).toBe(975)
    expect(samplePause(1, undefined, 1, STOCKFISH_PAUSE)).toBe(1350)
    expect(samplePause(1, 250, 1, STOCKFISH_PAUSE)).toBe(190)
    expect(replyAllowance(250)).toBe(190)
    expect(samplePause(1, 6000, 1)).toBe(100)
  })

  it('accepts an on-time result and releases a stalled reply', async () => {
    vi.useFakeTimers()
    try {
      const recover = vi.fn(() => 'fallback')
      expect(await replyBefore(Promise.resolve('e7e5'), 1400, recover)).toBe('e7e5')
      expect(recover).not.toHaveBeenCalled()
      const stalled = replyBefore(new Promise<string>(() => {}), 1400, recover)
      await vi.advanceTimersByTimeAsync(1399)
      expect(recover).not.toHaveBeenCalled()
      await vi.advanceTimersByTimeAsync(1)
      expect(await stalled).toBe('fallback')
    } finally {
      vi.useRealTimers()
    }
  })
})
