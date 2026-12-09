/**
 * 对局引擎：状态机 + 计时 + 撤销 + 无猜生成
 *
 * 设计要点：
 *  - 不依赖 Vue，纯 JS 类，便于单测
 *  - 计时用 performance.now() 差值累加，失焦/暂停不影响（对应 AC-10）
 *  - 撤销保存整盘快照（盘面+计时+计数），避免逐项回滚不一致（E-11）
 */
import {
  CELL,
  PHASE,
  MAX_REGEN,
  UNDO_LIMIT
} from './constants.js'
import {
  createBoard,
  placeMines,
  calc3BV,
  revealAt,
  countRevealed,
  countFlags,
  cloneBoard,
  flagAllRemaining,
  neighborsOf
} from './board.js'
import { createRng, randomSeed } from './rng.js'
import { isSolvableByLogic, findDeduction } from './solver.js'

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now())

export class GameEngine {
  constructor() {
    this.board = null
    this.phase = PHASE.READY
    this.cols = 0
    this.rows = 0
    this.mines = 0
    this.threeBV = 0
    this.flags = 0
    this.clicks = 0
    this.effectiveClicks = 0
    this.elapsedMs = 0
    this.startedAt = 0
    this.running = false
    this.undoUsed = 0
    this.undoSnapshot = null
    this.assisted = false
    this.hinted = false
    this.degraded = false
    this.detonated = null
    this.wrongFlags = []
    this.boomCause = []
    this.seed = 0
    this.noGuess = true
    this.noFlag = false
    this.useQuestion = false
    this.custom = false
    this.paused = false
  }

  /** 新建一局（ready 态，尚未布雷） */
  start({ cols, rows, mines, noGuess, noFlag, useQuestion, custom }) {
    this.cols = cols
    this.rows = rows
    this.mines = mines
    this.noGuess = !!noGuess
    // 玩法开关在开局时固定，局中不可变（避免统计口径漂移）
    this.noFlag = !!noFlag
    this.useQuestion = !!useQuestion
    this.custom = !!custom
    this.board = createBoard(cols, rows, mines)
    this.phase = PHASE.READY
    this.threeBV = 0
    this.flags = 0
    this.clicks = 0
    this.effectiveClicks = 0
    this.elapsedMs = 0
    this.startedAt = 0
    this.running = false
    this.undoUsed = 0
    this.undoSnapshot = null
    this.assisted = false
    this.hinted = false
    this.degraded = false
    this.detonated = null
    this.wrongFlags = []
    this.boomCause = []
    this.paused = false
    this.seed = randomSeed()
  }

  /** 保护区内可布雷格数是否足够（E-01） */
  canPlaceAt(index) {
    const total = this.cols * this.rows
    const col = index % this.cols
    const row = (index - col) / this.cols
    let protectedCount = 0
    for (let dr = -1; dr <= 1; dr++) {
      const r = row + dr
      if (r < 0 || r >= this.rows) continue
      for (let dc = -1; dc <= 1; dc++) {
        const c = col + dc
        if (c < 0 || c >= this.cols) continue
        protectedCount++
      }
    }
    return total - protectedCount >= this.mines
  }

  /**
   * 首点触发延迟布雷
   * 无猜模式下反复重排直到求解器判定可纯逻辑通关（AC-13 / AC-14）
   */
  seedBoard(index) {
    if (this.board.seeded) return true
    if (!this.canPlaceAt(index)) return false

    let attempt = 0
    const limit = this.noGuess ? MAX_REGEN : 1
    let ok = false

    while (attempt < limit) {
      // 每次重排用不同种子，但保留 base seed 以便复盘
      const rng = createRng((this.seed + attempt * 2654435761) >>> 0)
      if (!placeMines(this.board, index, rng)) return false
      attempt++
      if (!this.noGuess) {
        ok = true
        break
      }
      if (isSolvableByLogic(this.board, index)) {
        ok = true
        break
      }
    }

    if (!ok) {
      // 熔断：降级为标准盘，UI 需明示（E-02）
      this.degraded = true
      const rng = createRng(this.seed)
      placeMines(this.board, index, rng)
    }

    this.threeBV = calc3BV(this.board)
    this.phase = PHASE.PLAYING
    this.startTimer()
    return true
  }

  startTimer() {
    if (this.running) return
    this.startedAt = now()
    this.running = true
  }

  /** 累加已流逝时间并停止 */
  stopTimer() {
    if (!this.running) return
    this.elapsedMs += now() - this.startedAt
    this.running = false
  }

  /** 当前已用时间（ms） */
  getElapsed() {
    return this.elapsedMs + (this.running ? now() - this.startedAt : 0)
  }

  pause() {
    if (this.phase !== PHASE.PLAYING) return
    this.stopTimer()
    this.paused = true
  }

  resume() {
    if (this.phase !== PHASE.PLAYING || !this.paused) return
    this.paused = false
    this.startTimer()
  }

  get isOver() {
    return this.phase === PHASE.WON || this.phase === PHASE.LOST
  }

  get remainingMines() {
    return this.mines - this.flags
  }

  /** 保存撤销快照 */
  pushSnapshot() {
    if (this.undoUsed >= UNDO_LIMIT) return
    this.undoSnapshot = {
      board: cloneBoard(this.board),
      phase: this.phase,
      flags: this.flags,
      clicks: this.clicks,
      effectiveClicks: this.effectiveClicks,
      elapsedMs: this.getElapsed(),
      detonated: this.detonated,
      wrongFlags: this.wrongFlags.slice(),
      boomCause: this.boomCause.slice()
    }
  }

  /**
   * 撤销一步（整盘回滚）
   * @returns {boolean} 是否成功
   */
  undo() {
    if (this.undoUsed >= UNDO_LIMIT) return false
    if (!this.undoSnapshot) return false
    if (this.isOver && this.phase === PHASE.LOST) return false

    const s = this.undoSnapshot
    this.board = s.board
    this.phase = s.phase
    this.flags = s.flags
    this.clicks = s.clicks
    this.effectiveClicks = s.effectiveClicks
    this.detonated = s.detonated
    this.wrongFlags = s.wrongFlags
    this.boomCause = s.boomCause
    this.undoUsed++
    this.assisted = true
    this.undoSnapshot = null

    // 计时回滚后重新计时
    this.elapsedMs = s.elapsedMs
    if (this.phase === PHASE.PLAYING) {
      this.paused = false
      this.running = false
      this.startTimer()
    } else {
      this.running = false
    }
    return true
  }

  /** 左键翻开 */
  reveal(index) {
    if (this.phase === PHASE.WON || this.phase === PHASE.LOST) return { changed: false }
    if (this.phase === PHASE.READY) {
      if (!this.seedBoard(index)) return { changed: false, invalid: true }
    }
    if (this.phase !== PHASE.PLAYING) return { changed: false }

    const before = this.board.state[index]
    if (before === CELL.REVEALED || before === CELL.FLAGGED) return { changed: false }

    this.pushSnapshot()
    this.clicks++
    const { revealed, hitMine } = revealAt(this.board, index)
    if (revealed.length > 0) this.effectiveClicks++

    if (hitMine) {
      this.detonated = index
      this.fail()
      return { changed: true, revealed, lost: true }
    }

    this.checkWin()
    return { changed: true, revealed }
  }

  /**
   * 右键：插旗 / 问号 / 取消
   *
   * 状态流转（对应文档 12.2）：
   *   未开问号：HIDDEN ⇄ FLAGGED
   *   开问号  ：HIDDEN → FLAGGED → QUESTION → HIDDEN
   *
   * NF 禁旗模式下右键完全失效（F-20）。
   */
  toggleFlag(index) {
    if (this.phase !== PHASE.PLAYING) return { changed: false }
    if (this.noFlag) return { changed: false, disabled: true }

    const st = this.board.state[index]
    if (st === CELL.REVEALED) return { changed: false }

    this.pushSnapshot()
    this.clicks++

    if (st === CELL.HIDDEN) {
      this.board.state[index] = CELL.FLAGGED
      this.flags++
    } else if (st === CELL.FLAGGED) {
      if (this.useQuestion) {
        this.board.state[index] = CELL.QUESTION
        this.flags--
      } else {
        this.board.state[index] = CELL.HIDDEN
        this.flags--
      }
    } else if (st === CELL.QUESTION) {
      this.board.state[index] = CELL.HIDDEN
    }

    this.effectiveClicks++
    return { changed: true }
  }

  /**
   * 提示：高亮一个可确定推理的格子（F-19）
   *
   * 复用无猜求解器的单步推理能力，只给出"下一个能确定的格"，
   * 不做概率计算、不做多步搜索——保持实现简单且结论可靠。
   * 使用提示后本局标记 hinted，不写入最佳成绩（文档 13.2）。
   *
   * @returns {{index:number, kind:'safe'|'mine'}|null}
   */
  hint() {
    if (this.phase !== PHASE.PLAYING) return null
    const found = findDeduction(this.board)
    if (!found) return null
    this.hinted = true
    return found
  }

  /**
   * Chording：对已翻开的数字格快速展开
   * 旗数严格等于数字才生效；插错旗必然踩雷（AC-04/AC-05）
   */
  chord(index) {
    if (this.phase !== PHASE.PLAYING) return { changed: false }
    const { adjacent, state } = this.board
    if (state[index] !== CELL.REVEALED) return { changed: false }
    const num = adjacent[index]
    if (num <= 0) return { changed: false }

    const around = neighborsOf(this.board, index)
    let flagged = 0
    for (const n of around) if (state[n] === CELL.FLAGGED) flagged++
    if (flagged !== num) return { changed: false }

    // 问号格视同未翻开，也会被 chording 展开（与经典版一致）
    const targets = around.filter(
      (n) => state[n] === CELL.HIDDEN || state[n] === CELL.QUESTION
    )
    if (targets.length === 0) return { changed: false }

    this.pushSnapshot()
    this.clicks++

    const revealed = []
    let detonated = null
    // 先检查是否有雷，用于区分"因错旗而炸"
    for (const t of targets) {
      if (adjacent[t] === -1 && detonated === null) detonated = t
    }
    for (const t of targets) {
      const res = revealAt(this.board, t)
      revealed.push(...res.revealed)
    }
    if (revealed.length > 0) this.effectiveClicks++

    if (detonated !== null) {
      this.detonated = detonated
      this.boomCause = targets.filter((t) => adjacent[t] === -1)
      this.fail()
      return { changed: true, revealed, lost: true, chording: true }
    }

    this.checkWin()
    return { changed: true, revealed, chording: true }
  }

  /** 失败：揭示全盘，标注错旗 */
  fail() {
    this.stopTimer()
    this.phase = PHASE.LOST
    const { adjacent, state } = this.board
    this.wrongFlags = []
    for (let i = 0; i < state.length; i++) {
      if (state[i] === CELL.FLAGGED && adjacent[i] !== -1) {
        this.wrongFlags.push(i)
      }
    }
  }

  /** 胜利判定：已翻开数 == 总格数 − 雷数 */
  checkWin() {
    const total = this.cols * this.rows
    if (countRevealed(this.board) === total - this.mines) {
      this.stopTimer()
      flagAllRemaining(this.board)
      this.phase = PHASE.WON
      // 胜利后旗数按实际雷数校正，避免统计被负数影响
      this.flags = countFlags(this.board)
    }
  }

  /**
   * 结算指标
   * Time 用毫秒精度换算，展示 1 位小数（文档 13.3）
   */
  getStats() {
    const seconds = this.getElapsed() / 1000
    const bv = this.threeBV
    // 用时过短时 3BV/s 无意义（分母趋 0 会溢出），置 0 由 UI 显示 --
    const bvPerSec = seconds > 0.5 ? bv / seconds : 0
    return {
      phase: this.phase,
      seconds,
      threeBV: bv,
      bvPerSec,
      ioe: this.clicks > 0 ? bv / this.clicks : 0,
      accuracy: this.clicks > 0 ? this.effectiveClicks / this.clicks : 0,
      clicks: this.clicks,
      effectiveClicks: this.effectiveClicks,
      assisted: this.assisted,
      hinted: this.hinted,
      degraded: this.degraded,
      noGuess: this.noGuess,
      noFlag: this.noFlag,
      useQuestion: this.useQuestion,
      mines: this.mines,
      /** 自定义盘面不参与最佳成绩比较 */
      custom: this.custom
    }
  }

  /** 序列化为可存储的会话状态 */
  serialize() {
    return {
      cols: this.cols,
      rows: this.rows,
      mines: this.mines,
      noGuess: this.noGuess,
      noFlag: this.noFlag,
      useQuestion: this.useQuestion,
      custom: this.custom,
      seed: this.seed,
      phase: this.phase,
      threeBV: this.threeBV,
      flags: this.flags,
      clicks: this.clicks,
      effectiveClicks: this.effectiveClicks,
      elapsedMs: this.getElapsed(),
      undoUsed: this.undoUsed,
      assisted: this.assisted,
      hinted: this.hinted,
      degraded: this.degraded,
      detonated: this.detonated,
      wrongFlags: this.wrongFlags.slice(),
      boomCause: this.boomCause.slice(),
      seeded: this.board ? this.board.seeded : false,
      adjacent: this.board && this.board.adjacent ? Array.from(this.board.adjacent) : null,
      state: this.board ? Array.from(this.board.state) : null
    }
  }

  /** 从会话状态恢复（对应 AC-15） */
  static deserialize(data) {
    if (!data || !data.cols || !data.adjacent || !data.state) return null
    const e = new GameEngine()
    e.cols = data.cols
    e.rows = data.rows
    e.mines = data.mines
    e.noGuess = !!data.noGuess
    e.noFlag = !!data.noFlag
    e.useQuestion = !!data.useQuestion
    e.custom = !!data.custom
    e.seed = data.seed
    e.phase = data.phase
    e.threeBV = data.threeBV
    e.flags = data.flags
    e.clicks = data.clicks
    e.effectiveClicks = data.effectiveClicks
    e.elapsedMs = data.elapsedMs || 0
    e.undoUsed = data.undoUsed || 0
    e.assisted = !!data.assisted
    e.hinted = !!data.hinted
    e.degraded = !!data.degraded
    e.detonated = data.detonated ?? null
    e.wrongFlags = Array.isArray(data.wrongFlags) ? data.wrongFlags : []
    e.boomCause = Array.isArray(data.boomCause) ? data.boomCause : []
    e.running = false
    e.paused = false
    e.board = {
      cols: data.cols,
      rows: data.rows,
      mines: data.mines,
      seeded: !!data.seeded,
      adjacent: Int8Array.from(data.adjacent),
      state: Uint8Array.from(data.state)
    }
    return e
  }
}