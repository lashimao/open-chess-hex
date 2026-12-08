import { Chess, SQUARES, type Color, type Move, type PieceSymbol, type Square } from 'chess.js'

export type Material = Exclude<PieceSymbol, 'k'>

export const PIECE_NAMES: Record<PieceSymbol, string> = { p: '兵', n: '马', b: '象', r: '车', q: '后', k: '王' }
export const VALUE: Record<Material, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 }
export const otherSide = (side: Color): Color => side === 'w' ? 'b' : 'w'
export const ownRank = (square: Square, side: Color) => side === 'w' ? Number(square[1]) : 9 - Number(square[1])

const START_LIMIT = { n: 2, b: 2, r: 2, q: 1 } as const

/** Stockfish 19 counts every extra made piece against that side's missing pawns. */
export function promotionDebt(board: Chess, side: Color) {
  const tally = { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 }
  for (const piece of board.board().flat()) {
    if (piece?.color === side) tally[piece.type]++
  }
  const extra = Object.entries(START_LIMIT).reduce((sum, [piece, limit]) =>
    sum + Math.max(0, tally[piece as keyof typeof START_LIMIT] - limit), 0)
  return Math.max(0, tally.p + extra - 8)
}

/** Same chess and Stockfish bounds for every automatically produced board. */
export function safeAugmentPosition(board: Chess) {
  const turn = board.turn()
  const other = otherSide(turn)
  const otherKing = board.findPiece({ type: 'k', color: other })[0]
  return !!otherKing && !board.inCheck() && !board.isAttacked(otherKing, turn) &&
    board.board().flat().filter(Boolean).length <= 32 &&
    promotionDebt(board, 'w') === 0 && promotionDebt(board, 'b') === 0
}

/** Preserve a legacy save that predates Stockfish's extra-piece guard. New cards never pay a pawn. */
export function repairLegacyPosition(fen: string, player: Color): { fen: string; removed: Square[] } {
  const board = new Chess(fen)
  const debt = promotionDebt(board, player)
  if (!debt) return { fen, removed: [] }
  const candidates = board.findPiece({ type: 'p', color: player })
    .sort((a, b) => ownRank(a, player) - ownRank(b, player))
  const opposingKing = board.findPiece({ type: 'k', color: otherSide(board.turn()) })[0]

  function repair(start: number, removed: Square[]): { fen: string; removed: Square[] } | null {
    if (removed.length === debt) {
      const trial = new Chess(fen)
      for (const square of removed) trial.remove(square)
      if (!opposingKing || trial.isAttacked(opposingKing, trial.turn()) || (!board.inCheck() && trial.inCheck())) return null
      return { fen: trial.fen(), removed }
    }
    for (let i = start; i <= candidates.length - (debt - removed.length); i++) {
      const result = repair(i + 1, [...removed, candidates[i]])
      if (result) return result
    }
    return null
  }
  return repair(0, []) ?? { fen, removed: [] }
}

export type Ward = 'freeze' | 'shield' | 'curse' | 'gate' | 'sanctuary'
export type Reward =
  | { kind: 'revive' | 'recruit'; piece: Material; amount: 1 | 2; echoTurns?: number }
  | { kind: 'bait'; piece: 'p' | 'n' | 'r'; echoTurns: number; backlash: 'freeze' | 'curse'; duration: number }
  | { kind: 'contract'; sacrifice: 'n' | 'b'; from: 'p'; to: 'q' }
  | { kind: 'freeze' | 'shield' | 'curse'; pieces: readonly Material[]; amount: number; duration: number }
  | { kind: 'gate' | 'sanctuary'; amount: number; duration: number; zone: 'centre' | 'flank' | 'home' }

export interface HexMark {
  kind: Ward
  square: Square
  turns: number
}

export interface Echo {
  square: Square
  turns: number
  trap?: { kind: 'freeze' | 'curse'; turns: number }
}

export const WARD_NAME: Record<Ward, string> = {
  freeze: '冻结', shield: '护盾', curse: '缴械', gate: '封路', sanctuary: '庇护',
}

/** Prefer the original squares, then the other open squares of the same home rank. */
function homeSquares(piece: Material, side: Color): Square[] {
  const files: Record<Material, string> = { p: 'decfbgah', n: 'bgcfdeah', b: 'cfbgdeah', r: 'ahbgcfde', q: 'dcfebgah' }
  const home = ownRank(piece === 'p' ? 'a2' : 'a1', side)
  return [...files[piece]].map((file) => (file + home) as Square)
}

export interface AppliedReward {
  fen: string
  returned: Material[]
  summary: string
  marks?: HexMark[]
  echoes?: Echo[]
}

function opponentMoves(board: Chess, player: Color) {
  const fields = board.fen().split(' ')
  fields[1] = otherSide(player)
  fields[3] = '-'
  return new Chess(fields.join(' ')).moves({ verbose: true })
}

function sigilSquares(board: Chess, player: Color, reward: Extract<Reward, { zone: string }>): Square[] {
  const arrivals = new Map<Square, number>()
  for (const move of opponentMoves(board, player)) arrivals.set(move.to, (arrivals.get(move.to) ?? 0) + 1)
  const inZone = (sq: Square) => reward.zone === 'centre' ? inCentre(sq)
    : reward.zone === 'home' ? ownRank(sq, player) <= 3 : 'abgh'.includes(sq[0])
  const relevant = SQUARES.filter((sq) => {
    const piece = board.get(sq)
    return inZone(sq) && (reward.kind === 'sanctuary' ? piece?.color === player && piece.type !== 'k'
      : arrivals.has(sq) && (!piece || piece.color === player && piece.type !== 'k'))
  })
  const order = relevant.sort((a, b) => (arrivals.get(b) ?? 0) - (arrivals.get(a) ?? 0))
  if (reward.kind === 'sanctuary') return order.slice(0, reward.amount)
  const total = [...arrivals.values()].reduce((sum, count) => sum + count, 0)
  const selected: Square[] = []
  let blocked = 0
  for (const square of order) {
    const count = arrivals.get(square) ?? 0
    if (blocked + count > Math.floor(total / 2)) continue
    selected.push(square)
    blocked += count
    if (selected.length === reward.amount) break
  }
  return selected
}

/** An effect commits only if the promised position is safe for both the board and Stockfish. */
export function applyReward(fen: string, player: Color, grave: readonly Material[], reward: Reward): AppliedReward | null {
  const board = new Chess(fen)
  if (board.turn() !== player || board.isCheck()) return null
  if (reward.kind === 'gate' || reward.kind === 'sanctuary') {
    const squares = sigilSquares(board, player, reward)
    if (squares.length !== reward.amount) return null
    return { fen, returned: [], marks: squares.map((square) => ({ kind: reward.kind, square, turns: reward.duration })),
      summary: `${WARD_NAME[reward.kind]} ${squares.join('、')} · ${reward.duration} 回合` }
  }
  if (reward.kind === 'freeze' || reward.kind === 'shield' || reward.kind === 'curse') {
    const owner = reward.kind === 'shield' ? player : otherSide(player)
    const enemy = otherSide(owner)
    const projected = reward.kind === 'shield' ? [] : opponentMoves(board, player)
    const candidates = reward.pieces.flatMap((piece) => board.findPiece({ type: piece, color: owner })
      .map((square) => ({ square, piece, threatened: board.isAttacked(square, enemy),
        replies: projected.filter((move) => move.from === square && (reward.kind !== 'curse' || move.captured)).length })))
      .filter((candidate) => reward.kind === 'shield' || candidate.replies > 0)
    const ordered = candidates.sort((a, b) =>
      Number(b.threatened) - Number(a.threatened) || VALUE[b.piece] - VALUE[a.piece] ||
      b.replies - a.replies || ownRank(b.square, owner) - ownRank(a.square, owner))
    const targets: typeof ordered = []
    let blocked = 0
    for (const candidate of ordered) {
      if (reward.kind !== 'shield' && blocked + candidate.replies > Math.floor(projected.length / 2)) continue
      targets.push(candidate)
      blocked += candidate.replies
      if (targets.length === reward.amount) break
    }
    if (targets.length !== reward.amount) return null
    const marks = targets.map(({ square }) => ({ kind: reward.kind, square, turns: reward.duration } as HexMark))
    return { fen, returned: [], marks,
      summary: `${WARD_NAME[reward.kind]} ${targets.map(({piece, square}) => `${square}${PIECE_NAMES[piece]}`).join('、')} · ${reward.duration} 回合` }
  }
  if (reward.kind === 'contract') {
    for (const sacrifice of board.findPiece({ type: reward.sacrifice, color: player })) {
      for (const pawn of board.findPiece({ type: reward.from, color: player })) {
        const trial = new Chess(fen)
        trial.remove(sacrifice)
        trial.remove(pawn)
        if (trial.put({ type: reward.to, color: player }, pawn) && safeAugmentPosition(trial)) {
          return { fen: trial.fen(), returned: [], summary: `献祭 ${sacrifice} 的${PIECE_NAMES[reward.sacrifice]}，${pawn} 升后` }
        }
      }
    }
    return null
  }

  if (reward.kind === 'bait') {
    const summon = applyReward(fen, player, grave, { kind: 'recruit', piece: reward.piece, amount: 1, echoTurns: reward.echoTurns })
    if (!summon?.echoes?.length) return null
    return { ...summon, echoes: summon.echoes.map((echo) => ({
      ...echo, trap: { kind: reward.backlash, turns: reward.duration },
    })), summary: `${summon.echoes[0].square} 布下${PIECE_NAMES[reward.piece]}诱饵` }
  }

  if (reward.kind !== 'recruit' && reward.kind !== 'revive') return null
  const { kind, piece, amount, echoTurns } = reward
  if (kind === 'revive' && grave.filter((value) => value === piece).length < amount) return null
  const seats = homeSquares(piece, player).filter((square) => !board.get(square))
  function place(start: number, placed: Square[]): Square[] | null {
    if (placed.length === amount) return safeAugmentPosition(board) ? placed : null
    for (let i = start; i <= seats.length - (amount - placed.length); i++) {
      const square = seats[i]
      if (!board.put({ type: piece, color: player }, square)) continue
      const result = place(i + 1, [...placed, square])
      if (result) return result
      board.remove(square)
    }
    return null
  }
  const placed = place(0, [])
  if (!placed) return null
  return {
    fen: board.fen(),
    returned: kind === 'revive' ? Array.from({ length: amount }, () => piece) : [],
    echoes: echoTurns ? placed.map((square) => ({ square, turns: echoTurns })) : undefined,
    summary: `${kind === 'revive' ? '复活' : '召唤'} ${amount} 枚${echoTurns ? '幻影' : ''}${PIECE_NAMES[piece]} · ${placed.join('、')}`,
  }
}

export function inCentre(square: Square) {
  return 'cdef'.includes(square[0]) && '3456'.includes(square[1])
}

export function passedPawns(board: Chess, side: Color) {
  const enemies = board.findPiece({ type: 'p', color: otherSide(side) })
  return board.findPiece({ type: 'p', color: side }).filter((square) =>
    !enemies.some((enemy) => Math.abs(enemy.charCodeAt(0) - square.charCodeAt(0)) <= 1 &&
      ownRank(enemy, side) > ownRank(square, side)))
}

function castleRook(move: Move): { from: Square; to: Square } | null {
  if (!move.san.startsWith('O-O')) return null
  const long = move.san.startsWith('O-O-O')
  const rank = move.color === 'w' ? '1' : '8'
  return { from: ((long ? 'a' : 'h') + rank) as Square, to: ((long ? 'd' : 'f') + rank) as Square }
}

function capturedAt(move: Move): Square | null {
  if (!move.captured) return null
  return move.flags.includes('e') ? (move.to[0] + move.from[1]) as Square : move.to
}

/** Restrictions never suppress a check evasion or remove most of the available replies. */
export function spellReplies(board: Chess, marks: readonly HexMark[]): string[] | undefined {
  if (!marks.length || board.isCheck()) return undefined
  const all = board.moves({ verbose: true })
  let allowed = all
  const floor = Math.max(1, Math.ceil(all.length * 0.5))
  for (const mark of marks) {
    const kept = allowed.filter((move) => {
      const castle = castleRook(move)
      switch (mark.kind) {
        case 'freeze': return move.from !== mark.square && castle?.from !== mark.square
        case 'curse': return move.from !== mark.square || !move.captured
        case 'gate': return move.to !== mark.square && castle?.to !== mark.square
        case 'shield':
        case 'sanctuary': return capturedAt(move) !== mark.square
      }
    })
    if (kept.length >= floor) allowed = kept
  }
  return allowed.length < all.length ? allowed.map((move) => move.lan) : undefined
}

export function marksAfterMove(marks: readonly HexMark[], move: Move, player: Color): HexMark[] {
  const took = capturedAt(move)
  const castle = castleRook(move)
  return marks.flatMap((mark) => {
    const field = mark.kind === 'gate' || mark.kind === 'sanctuary'
    if (!field && took === mark.square) return []
    const own = move.color === player
    const turns = mark.turns - Number(!own)
    if (turns <= 0) return []
    if (!field && own === (mark.kind === 'shield')) {
      if (mark.square === move.from) return [{ ...mark, turns, square: move.to }]
      if (castle?.from === mark.square) return [{ ...mark, turns, square: castle.to }]
    }
    return [{ ...mark, turns }]
  })
}

export function isEchoCapture(echoes: readonly Echo[], move: Move) {
  return echoes.some((echo) => echo.square === capturedAt(move))
}

export function echoesAfterMove(echoes: readonly Echo[], move: Move, player: Color): Echo[] {
  const took = capturedAt(move)
  const own = move.color === player
  return echoes.filter((echo) => echo.square !== took).map((echo) => ({
    ...echo, square: own && echo.square === move.from ? move.to : echo.square,
    turns: echo.turns - Number(!own),
  }))
}

export function baitBacklash(echoes: readonly Echo[], move: Move, player: Color): HexMark | undefined {
  if (move.color === player || move.piece === 'k') return
  const bait = echoes.find((echo) => echo.square === capturedAt(move) && echo.trap)
  return bait?.trap && { ...bait.trap, square: move.to }
}

/** Expired echoes wait if they are holding a king's legal position together. */
export function expireEchoes(fen: string, echoes: readonly Echo[]): { fen: string; removed: Square[] } {
  const expired = echoes.filter((echo) => echo.turns <= 0)
  if (!expired.length) return { fen, removed: [] }
  let board = new Chess(fen)
  const removed: Square[] = []
  for (const echo of expired) {
    const trial = new Chess(board.fen())
    trial.remove(echo.square)
    if (safeAugmentPosition(trial)) {
      board = trial
      removed.push(echo.square)
    }
  }
  return { fen: board.fen(), removed }
}
