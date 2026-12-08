export const STOCKFISH_PAUSE = [600, 1350] as const
export const STOCKFISH_REPLY_LIMIT = 1400

export function samplePause(
  random: number,
  left: number | undefined,
  tempo = 1,
  range?: readonly [number, number],
) {
  const delay = range ? range[0] + (range[1] - range[0]) * random : (350 + 500 * random) * tempo
  if (left === undefined) return delay
  return Math.min(delay, range ? Math.max(0, left - 60) : left / 60)
}

/** Time available for both engine attempts, including any wait for a warm search. */
export function replyAllowance(left?: number) {
  return left === undefined ? STOCKFISH_REPLY_LIMIT : Math.min(STOCKFISH_REPLY_LIMIT, Math.max(0, left - 60))
}

export async function replyBefore<T>(work: Promise<T>, limit: number, expire: () => T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([work, new Promise<T>((resolve) => { timer = setTimeout(() => resolve(expire()), limit) })])
  } finally {
    clearTimeout(timer)
  }
}
