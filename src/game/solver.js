/**
 * 无猜（No-Guess）盘面求解器
 *
 * 只用人类可用的推理规则，不使用概率或枚举搜索：
 *   R1 某数字剩余未知格数 == 剩余雷数  → 全是雷
 *   R2 某数字雷已插满                → 其余格安全
 *   R3 相邻数字的未知格集合差集推出结论（1-2-1、1-1 等定式的底层规则）
 *   R4 收尾时用全局剩余雷数收口
 *
 * 参见文档 2.3 / AC-13 / AC-14
 */
import { neighborsOf } from './board.js'

const UNKNOWN = 0
const SAFE = 1
const MINE = 2

/**
 * 判断从 startIndex 首点出发，盘面能否仅靠逻辑推完全部非雷格
 * @returns {boolean}
 */
export function isSolvableByLogic(board, startIndex) {
  const { adjacent, cols, rows, mines } = board
  const total = cols * rows
  if (!adjacent) return false
  if (mines === 0) return true

  // known：0 未知 / 1 已确认安全（含已翻开）/ 2 已确认是雷
  const known = new Uint8Array(total)
  const mineCount = () => {
    let n = 0
    for (let i = 0; i < total; i++) if (known[i] === MINE) n++
    return n
  }

  /** 翻开一个已确认安全的格子，0 格继续向外扩散 */
  const revealSafe = (start) => {
    const stack = [start]
    while (stack.length) {
      const cur = stack.pop()
      if (known[cur] === SAFE || known[cur] === MINE) continue
      known[cur] = SAFE
      if (adjacent[cur] === 0) {
        for (const n of neighborsOf(board, cur)) {
          if (known[n] === UNKNOWN) stack.push(n)
        }
      }
    }
  }

  revealSafe(startIndex)

  const maxIterations = total * 2 + 16
  for (let iter = 0; iter < maxIterations; iter++) {
    let progress = false

    // ---- 构造所有约束：每个已翻开且 adjacent > 0 的数字格 ----
    const constraints = []
    for (let i = 0; i < total; i++) {
      if (known[i] !== SAFE || adjacent[i] <= 0) continue
      const unknown = []
      let flagged = 0
      for (const n of neighborsOf(board, i)) {
        if (known[n] === MINE) flagged++
        else if (known[n] === UNKNOWN) unknown.push(n)
      }
      if (unknown.length === 0) continue
      constraints.push({
        cell: i,
        unknown,
        unknownSet: new Set(unknown),
        rem: adjacent[i] - flagged
      })
    }

    // ---- R1 / R2：单约束推理 ----
    for (const c of constraints) {
      if (c.unknown.length === 0) continue
      if (c.rem === 0) {
        for (const n of c.unknown) {
          if (known[n] === UNKNOWN) {
            revealSafe(n)
            progress = true
          }
        }
      } else if (c.rem === c.unknown.length) {
        for (const n of c.unknown) {
          if (known[n] === UNKNOWN) {
            known[n] = MINE
            progress = true
          }
        }
      }
    }

    // ---- R3：子集差集推理 ----
    // 只有共享未知格的约束才可能构成子集关系，按未知格分组后两两比较
    const groups = new Map()
    for (let ci = 0; ci < constraints.length; ci++) {
      for (const n of constraints[ci].unknown) {
        let list = groups.get(n)
        if (!list) {
          list = []
          groups.set(n, list)
        }
        list.push(ci)
      }
    }

    for (const list of groups.values()) {
      if (list.length < 2) continue
      for (let x = 0; x < list.length; x++) {
        for (let y = x + 1; y < list.length; y++) {
          const ca = constraints[list[x]]
          const cb = constraints[list[y]]
          // 尝试两个方向：A ⊂ B 与 B ⊂ A
          progress = applySubset(ca, cb, known, revealSafe) || progress
          progress = applySubset(cb, ca, known, revealSafe) || progress
        }
      }
    }

    // ---- R4：全局雷数收口 ----
    let unknownCount = 0
    for (let i = 0; i < total; i++) if (known[i] === UNKNOWN) unknownCount++
    const remaining = mines - mineCount()
    if (unknownCount > 0) {
      if (remaining === 0) {
        for (let i = 0; i < total; i++) {
          if (known[i] === UNKNOWN) {
            revealSafe(i)
            progress = true
          }
        }
      } else if (remaining === unknownCount) {
        for (let i = 0; i < total; i++) {
          if (known[i] === UNKNOWN) {
            known[i] = MINE
            progress = true
          }
        }
      }
    }

    if (!progress) break
  }

  // 全部非雷格都必须被确认安全，才算纯逻辑可解
  for (let i = 0; i < total; i++) {
    if (adjacent[i] !== -1 && known[i] !== SAFE) return false
  }
  return true
}

/**
 * 若 small ⊂ large，则差值区域内的雷数 = rem_large − rem_small
 * 差集内雷数为 0 → 全安全；等于差集大小 → 全是雷
 */
function applySubset(small, large, known, revealSafe) {
  if (small.unknown.length >= large.unknown.length) return false
  for (const n of small.unknown) {
    if (!large.unknownSet.has(n)) return false
  }
  const diff = []
  for (const n of large.unknown) {
    if (!small.unknownSet.has(n)) diff.push(n)
  }
  if (diff.length === 0) return false
  const delta = large.rem - small.rem
  let progress = false
  if (delta === 0) {
    for (const n of diff) {
      if (known[n] === UNKNOWN) {
        revealSafe(n)
        progress = true
      }
    }
  } else if (delta === diff.length) {
    for (const n of diff) {
      if (known[n] === UNKNOWN) {
        known[n] = MINE
        progress = true
      }
    }
  }
  return progress
}
/**
 * 单步提示：在"已翻开盘面"上找出一个可确定推理的格子（F-19）
 *
 * 与 isSolvableByLogic 的区别：这里只做一层 R1 / R2 推理，
 * 不追求推完整盘，也不需要枚举搜索，成本极低。
 * 优先返回"安全格"（可直接点开），其次返回"可确定的雷"（可插旗）。
 *
 * @param {object} board 当前盘面（state 反映玩家已翻开/插旗情况）
 * @returns {{index:number, kind:'safe'|'mine', from:number}|null}
 *   from 为推理所依据的数字格，便于 UI 高亮来源
 */
export function findDeduction(board) {
  const { adjacent, state, cols, rows } = board
  if (!adjacent) return null
  const total = cols * rows

  // 记录已翻开但尚未被"已解决"的数字格
  const nums = []
  for (let i = 0; i < total; i++) {
    if (state[i] === 1 /* REVEALED */ && adjacent[i] > 0) nums.push(i)
  }

  // R2 优先：某数字雷已插满 → 周围未翻开格全部安全
  for (const i of nums) {
    let flagged = 0
    const unknown = []
    for (const n of neighborsOf(board, i)) {
      if (state[n] === 2 /* FLAGGED */) flagged++
      else if (state[n] === 0 || state[n] === 3 /* HIDDEN / QUESTION */) unknown.push(n)
    }
    if (unknown.length === 0) continue
    if (flagged === adjacent[i]) {
      return { index: unknown[0], kind: 'safe', from: i }
    }
  }

  // R1：某数字剩余未知格数恰好等于剩余雷数 → 这些都是雷
  for (const i of nums) {
    let flagged = 0
    const unknown = []
    for (const n of neighborsOf(board, i)) {
      if (state[n] === 2) flagged++
      else if (state[n] === 0 || state[n] === 3) unknown.push(n)
    }
    if (unknown.length === 0) continue
    if (adjacent[i] - flagged === unknown.length) {
      return { index: unknown[0], kind: 'mine', from: i }
    }
  }

  return null
}
