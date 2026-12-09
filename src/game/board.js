/**
 * 盘面数据与纯逻辑操作（不含任何 UI / 计时）
 *
 * 表示方式：
 *   adjacent: Int8Array，-1 表示该格是雷，0~8 表示周围雷数
 *   state:    Uint8Array，取值见 constants.CELL
 * 全部用一维数组存，索引 = row * cols + col
 */
import { CELL } from './constants.js'
import { pickIndices } from './rng.js'

/** 创建空盘面（尚未布雷） */
export function createBoard(cols, rows, mines) {
  return {
    cols,
    rows,
    mines,
    seeded: false,
    adjacent: null,
    state: new Uint8Array(cols * rows)
  }
}

export function indexOf(board, col, row) {
  return row * board.cols + col
}

export function coordsOf(board, index) {
  return { col: index % board.cols, row: Math.floor(index / board.cols) }
}

/** 取某格周围 8 格的索引 */
export function neighborsOf(board, index) {
  const { cols, rows } = board
  const col = index % cols
  const row = (index - col) / cols
  const out = []
  for (let dr = -1; dr <= 1; dr++) {
    const r = row + dr
    if (r < 0 || r >= rows) continue
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue
      const c = col + dc
      if (c < 0 || c >= cols) continue
      out.push(r * cols + c)
    }
  }
  return out
}

/**
 * 延迟布雷：以 safeIndex 为中心排除 3×3 后再随机布雷
 * 保证首点本身及其八邻域均无雷 —— 即首点必为 0，必开一片
 * @returns {boolean} 可用格数不足时返回 false（调用方需拒绝开局）
 */
export function placeMines(board, safeIndex, rng) {
  const { cols, rows, mines } = board
  const total = cols * rows

  // 中心 + 八邻域，构成首点保护区
  const safeCol = safeIndex % cols
  const safeRow = (safeIndex - safeCol) / cols
  const protectedSet = new Set([safeIndex])
  for (let dr = -1; dr <= 1; dr++) {
    const r = safeRow + dr
    if (r < 0 || r >= rows) continue
    for (let dc = -1; dc <= 1; dc++) {
      const c = safeCol + dc
      if (c < 0 || c >= cols) continue
      protectedSet.add(r * cols + c)
    }
  }

  const picked = pickIndices(total, mines, rng, (i) => protectedSet.has(i))
  if (!picked) return false

  const adjacent = new Int8Array(total)
  for (const i of picked) adjacent[i] = -1

  for (let i = 0; i < total; i++) {
    if (adjacent[i] === -1) continue
    let count = 0
    for (const n of neighborsOf(board, i)) {
      if (adjacent[n] === -1) count++
    }
    adjacent[i] = count
  }

  board.adjacent = adjacent
  board.state = new Uint8Array(total)
  board.seeded = true
  return true
}

/**
 * 计算 3BV（Bechtel's Board Benchmark Value）
 * = 空白区连通块数 + 未并入空白区的独立数字格数
 * 口径见文档 1.4 / 9.3
 */
export function calc3BV(board) {
  const { cols, adjacent } = board
  const total = board.rows * cols
  if (!adjacent) return 0
  const covered = new Uint8Array(total)
  let bv = 0

  // 第一遍：每个未覆盖的 0 格开启一个空白连通块，计 1 次点击
  // 只标记连通块（含边界数字格），数字格仅标记、不扩散
  for (let i = 0; i < total; i++) {
    if (covered[i] || adjacent[i] !== 0) continue
    bv++
    const stack = [i]
    covered[i] = 1
    while (stack.length) {
      const cur = stack.pop()
      for (const n of neighborsOf(board, cur)) {
        if (covered[n] || adjacent[n] === -1) continue
        covered[n] = 1
        if (adjacent[n] === 0) stack.push(n)
      }
    }
  }

  // 第二遍：未被任何空白块覆盖的数字格，各需单独点击一次
  for (let i = 0; i < total; i++) {
    if (!covered[i] && adjacent[i] > 0) bv++
  }
  return bv
}

/**
 * 翻开一格并返回所有因此变为已翻开的索引
 * 0 格使用显式栈迭代展开，避免递归爆栈（对应 AC-03）
 *
 * 注意：问号标记（QUESTION）视同未翻开，可以被左键翻开，
 * 也会被空白区连锁展开带走——这是经典版的行为。
 * @returns {{revealed:number[], hitMine:boolean}}
 */
export function revealAt(board, index) {
  const { adjacent, state, cols } = board
  const total = board.rows * cols
  const revealed = []

  if (state[index] === CELL.REVEALED || state[index] === CELL.FLAGGED) {
    return { revealed, hitMine: false }
  }

  if (adjacent[index] === -1) {
    state[index] = CELL.REVEALED
    return { revealed: [index], hitMine: true }
  }

  const stack = [index]
  while (stack.length) {
    const cur = stack.pop()
    if (state[cur] === CELL.REVEALED || state[cur] === CELL.FLAGGED) continue
    state[cur] = CELL.REVEALED
    revealed.push(cur)
    if (adjacent[cur] === 0) {
      for (const n of neighborsOf(board, cur)) {
        if (state[n] !== CELL.REVEALED && state[n] !== CELL.FLAGGED) stack.push(n)
      }
    }
  }
  void total
  return { revealed, hitMine: false }
}

/** 统计已翻开格数 */
export function countRevealed(board) {
  let n = 0
  for (let i = 0; i < board.state.length; i++) {
    if (board.state[i] === CELL.REVEALED) n++
  }
  return n
}

/** 统计插旗数 */
export function countFlags(board) {
  let n = 0
  for (let i = 0; i < board.state.length; i++) {
    if (board.state[i] === CELL.FLAGGED) n++
  }
  return n
}

/** 深拷贝盘面，用于撤销快照（depth 仅 1 步，开销可忽略） */
export function cloneBoard(board) {
  return {
    cols: board.cols,
    rows: board.rows,
    mines: board.mines,
    seeded: board.seeded,
    adjacent: board.adjacent ? Int8Array.from(board.adjacent) : null,
    state: Uint8Array.from(board.state)
  }
}

/** 胜利后把剩余未翻开格全部标为旗（AC-08） */
export function flagAllRemaining(board) {
  for (let i = 0; i < board.state.length; i++) {
    // 未翻开与问号格都补成旗（问号不含雷信息，胜利时直接覆盖）
    const s = board.state[i]
    if (s === CELL.HIDDEN || s === CELL.QUESTION) board.state[i] = CELL.FLAGGED
  }
}