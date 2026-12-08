/**
 * The game in progress, saved after every move so leaving the screen, the Android
 * back button or a reload never loses it. One slot per mode; finished games move to the DB.
 */
import { endOfRun, HEX_STORAGE, savedHexRun, type HexRun } from '../hex/run'
import type { ChallengePly } from './challenges'

export interface LiveGame {
  kind: 'bot' | 'local' | 'variant'
  /** bot games, and variant games against a bot */
  botId?: string
  userColor?: 'w' | 'b'
  /** local games, and variant games between two players */
  autoFlip?: boolean
  tc: string
  /** the start position, when it isn't the usual one */
  fen?: string
  /** SAN moves; in a variant game only shown (Fairy-Stockfish's notation), `moves` is what is replayed */
  sans: string[]
  /** variant games: the catalog id */
  variantId?: string
  /** variant games: the moves in UCI, as the rules library replays them */
  moves?: string[]
  /** variant games: two players at one screen */
  twoPlayers?: boolean
  clock?: { w: number; b: number }
  /** challenge bots: their state after each ply (see challenges.ts) */
  challenge?: ChallengePly[]
  hex?: HexRun
  savedAt: number
}

const key = (kind: LiveGame['kind']) => `oc-live-${kind}`

const strings = (x: unknown): x is string[] => Array.isArray(x) && x.every((s) => typeof s === 'string')

/** Whether a stored game can be replayed: variant games by their UCI moves, the others by SAN. */
function valid(g: LiveGame, kind: LiveGame['kind']): boolean {
  if (g.kind !== kind || !strings(g.sans)) return false
  if (kind === 'bot' && g.hex) return savedHexRun(g.hex) !== null
  if (kind !== 'variant') return g.sans.length > 0
  return typeof g.variantId === 'string' && strings(g.moves) && g.moves.length > 0
}

export function loadLiveGame(kind: LiveGame['kind']): LiveGame | null {
  try {
    const raw = localStorage.getItem(key(kind))
    if (!raw) return null
    const g = JSON.parse(raw) as LiveGame
    return g && valid(g, kind) ? g : null
  } catch {
    return null
  }
}

/** Saves the game; an empty one is ignored so opening a new board never wipes a saved game. */
export function saveLiveGame(g: Omit<LiveGame, 'savedAt'>) {
  if (!(g.kind === 'variant' ? g.moves?.length : g.sans.length || g.hex)) return
  try {
    localStorage.setItem(key(g.kind), JSON.stringify({ ...g, savedAt: Date.now() }))
  } catch {
    // storage full or blocked: the game just isn't resumable
  }
}

export function clearLiveGame(kind: LiveGame['kind']) {
  try {
    localStorage.removeItem(key(kind))
  } catch {
    // ignore
  }
}

/** Upgrade an unfinished game from the old standalone entry without overwriting any bot save. */
export function loadOrMigrateBotGame(): LiveGame | null {
  const existing = loadLiveGame('bot')
  if (existing) return existing
  try {
    if (localStorage.getItem('oc-hex-migrated')) return null
    const run = savedHexRun(JSON.parse(localStorage.getItem(HEX_STORAGE) || 'null'))
    if (!run || endOfRun(run) || (!run.timeline.length && !run.draft?.refreshed.some(Boolean))) return null
    saveLiveGame({ kind: 'bot', botId: 'stockfish', userColor: run.player, tc: 'none',
      fen: run.startFen, sans: run.timeline.flatMap((event) => event.kind === 'move' ? [event.move.san] : []), hex: run })
    const migrated = loadLiveGame('bot')
    if (migrated) localStorage.setItem('oc-hex-migrated', '1')
    return migrated
  } catch {
    return null
  }
}
