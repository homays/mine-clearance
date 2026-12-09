/**
 * 核心逻辑自测（Node 环境，不依赖浏览器）
 * 覆盖文档第 15 章的 AC-01 / AC-03 / AC-04 / AC-05 / AC-08 / AC-13 / AC-16
 * 运行：node scripts/selftest.mjs
 */
import { GameEngine } from '../src/game/engine.js'
import { createBoard, placeMines, calc3BV, revealAt, countRevealed, neighborsOf } from '../src/game/board.js'
import { isSolvableByLogic } from '../src/game/solver.js'
import { createRng } from '../src/game/rng.js'
import { CELL, LEVELS } from '../src/game/constants.js'

let pass = 0
let fail = 0
const failures = []

function check(name, cond, detail = '') {
  if (cond) {
    pass++
  } else {
    fail++
    failures.push(`${name}${detail ? ' — ' + detail : ''}`)
  }
}

/* ---------- AC-01 首点安全：首点必为 0 ---------- */
{
  let ok = true
  let detail = ''
  for (const key of ['beginner', 'intermediate', 'expert']) {
    const cfg = LEVELS[key]
    for (let t = 0; t < 60; t++) {
      const board = createBoard(cfg.cols, cfg.rows, cfg.mines)
      const total = cfg.cols * cfg.rows
      const idx = Math.floor(Math.random() * total)
      const rng = createRng((t * 7919 + 13) >>> 0)
      if (!placeMines(board, idx, rng)) {
        ok = false
        detail = `${key} 布雷失败`
        break
      }
      if (board.adjacent[idx] !== 0) {
        ok = false
        detail = `${key} 首点相邻雷数=${board.adjacent[idx]}`
        break
      }
      if (board.adjacent[idx] === -1) {
        ok = false
        detail = `${key} 首点是雷`
        break
      }
      // 八邻域也必须无雷
      for (const n of neighborsOf(board, idx)) {
        if (board.adjacent[n] === -1) {
          ok = false
          detail = `${key} 首点八邻域有雷`
          break
        }
      }
      // 雷数必须准确
      let mines = 0
      for (let i = 0; i < total; i++) if (board.adjacent[i] === -1) mines++
      if (mines !== cfg.mines) {
        ok = false
        detail = `${key} 雷数=${mines} 期望=${cfg.mines}`
        break
      }
    }
  }
  check('AC-01 首点及其八邻域无雷、雷数正确', ok, detail)
}

/* ---------- AC-02 首点必开一片 ---------- */
{
  const cfg = LEVELS.intermediate
  const board = createBoard(cfg.cols, cfg.rows, cfg.mines)
  const idx = Math.floor((cfg.cols * cfg.rows) / 2)
  placeMines(board, idx, createRng(2026))
  const { revealed } = revealAt(board, idx)
  check('AC-02 首点翻开格数 >= 9', revealed.length >= 9, `实际 ${revealed.length}`)
}

/* ---------- AC-03 0 雷全盘展开不爆栈 ---------- */
{
  const cols = 30
  const rows = 16
  const board = createBoard(cols, rows, 0)
  board.adjacent = new Int8Array(cols * rows) // 全 0
  board.seeded = true
  const { revealed } = revealAt(board, 0)
  check('AC-03 0 雷盘单击全盘展开', revealed.length === cols * rows, `实际 ${revealed.length}`)
}

/* ---------- AC-04 / AC-05 chording ---------- */
{
  const e = new GameEngine()
  e.start({ cols: 9, rows: 9, mines: 10, noGuess: false })
  e.seed = 2026001 // 固定种子，保证用例可复现
  const ok = e.seedBoard(40)
  check('AC-04 布雷成功', ok)
  // 布雷后需先翻开一片，才有数字格可用于 chording
  e.reveal(40)

  // 找一个"已翻开、是数字、且周围存在未翻开安全格"的格子用于 chording
  // 不能只取第一个数字格，否则可能出现周围全是雷、无格可翻的情况
  const b = e.board
  let target = -1
  for (let i = 0; i < b.state.length; i++) {
    if (b.state[i] !== CELL.REVEALED || b.adjacent[i] <= 0) continue
    const around = neighborsOf(b, i)
    const hiddenSafe = around.filter((n) => b.adjacent[n] !== -1 && b.state[n] === CELL.HIDDEN)
    if (hiddenSafe.length > 0) {
      target = i
      break
    }
  }
  check('AC-04 存在可 chord 的数字格', target >= 0)

  if (target >= 0) {
    const num = b.adjacent[target]
    const around = neighborsOf(b, target)
    // 旗数不足时 chord 应静默无变化
    const res1 = e.chord(target)
    check('AC-04 旗数不匹配时 chording 无响应', res1.changed === false)

    // 正确插旗：把周围所有雷都插上，使旗数恰好等于数字
    let flagged = 0
    for (const n of around) {
      if (b.adjacent[n] === -1) {
        b.state[n] = CELL.FLAGGED
        flagged++
      }
    }
    // 插旗后重新统计"仍可被 chord 翻开"的格子（排除刚插的雷）
    const stillHidden = around.filter((n) => b.state[n] === CELL.HIDDEN)
    check('AC-04 插旗后仍有可翻开格', flagged === num && stillHidden.length > 0,
      `flagged=${flagged} num=${num} stillHidden=${stillHidden.length}`)

    const before = countRevealed(b)
    const res2 = e.chord(target)
    check('AC-04 旗数匹配时 chording 生效', res2.changed === true)
    check('AC-04 chording 确实翻开了格子', countRevealed(b) > before)

    // AC-05：故意插错旗，chording 必踩雷
    const e2 = new GameEngine()
    e2.start({ cols: 9, rows: 9, mines: 10, noGuess: false })
    e2.seed = 2026001
    e2.seedBoard(40)
    e2.reveal(40)
    const b2 = e2.board
    let t2 = -1
    for (let i = 0; i < b2.state.length; i++) {
      if (b2.state[i] === CELL.REVEALED && b2.adjacent[i] > 0) {
        t2 = i
        break
      }
    }
    if (t2 >= 0) {
      const num2 = b2.adjacent[t2]
      const around2 = neighborsOf(b2, t2)
      const safeAround = around2.filter((n) => b2.adjacent[n] !== -1)
      // 在安全格上插 num2 面错旗
      let placed = 0
      for (const n of safeAround) {
        if (placed >= num2) break
        b2.state[n] = CELL.FLAGGED
        placed++
      }
      if (placed === num2) {
        const res = e2.chord(t2)
        check('AC-05 插错旗 chording 必然踩雷', res.lost === true, `lost=${res.lost}`)
      } else {
        check('AC-05 插错旗场景构造（跳过）', true)
      }
    }
  }
}

/* ---------- AC-08 胜利判定与自动插旗 ---------- */
{
  const e = new GameEngine()
  e.start({ cols: 5, rows: 5, mines: 3, noGuess: false })
  e.seed = 2026012
  e.seedBoard(12)
  // 逐个翻开所有非雷格
  const b = e.board
  for (let i = 0; i < b.state.length; i++) {
    if (b.adjacent[i] !== -1) {
      e.reveal(i)
      if (e.phase === 'won') break
    }
  }
  check('AC-08 翻开所有非雷格即胜利', e.phase === 'won', `phase=${e.phase}`)
  let hidden = 0
  let flagged = 0
  for (let i = 0; i < b.state.length; i++) {
    if (b.state[i] === CELL.HIDDEN) hidden++
    if (b.state[i] === CELL.FLAGGED) flagged++
  }
  check('AC-08 胜利后剩余未翻开格已自动插旗', hidden === 0 && flagged === 3, `hidden=${hidden} flagged=${flagged}`)
}

/* ---------- AC-13 无猜盘面可纯逻辑通关（抽样） ---------- */
{
  let generated = 0
  let solvable = 0
  let degraded = 0
  const samples = 30
  for (let t = 0; t < samples; t++) {
    const e = new GameEngine()
    e.start({ cols: 9, rows: 9, mines: 10, noGuess: true })
    e.seedBoard(40 + t)
    generated++
    if (e.degraded) degraded++
    else solvable++
  }
  check(
    'AC-13 初级无猜盘面生成成功率 >= 90%',
    solvable / generated >= 0.9,
    `可解 ${solvable}/${generated}，降级 ${degraded}`
  )

  // 直接验证求解器：对已生成的盘再跑一次，必须为 true
  const e2 = new GameEngine()
  e2.start({ cols: 9, rows: 9, mines: 10, noGuess: true })
  e2.seedBoard(77)
  if (!e2.degraded) {
    const ok = isSolvableByLogic(e2.board, 77)
    check('AC-13 求解器复验一致', ok === true, `solver=${ok}`)
  } else {
    check('AC-13 求解器复验（该盘降级，跳过）', true)
  }
}

/* ---------- AC-16 3BV 计算口径 ---------- */
{
  // 手工构造：3×3 盘、1 颗雷在角上
  // 雷(0,0)；其余都是 1~2，无 0 格 → 3BV = 8 个数字格
  const board = createBoard(3, 3, 1)
  const adj = new Int8Array([-1, 1, 1, 1, 1, 1, 1, 1, 1])
  board.adjacent = adj
  board.seeded = true
  check('AC-16 无空白格时 3BV = 非雷格数', calc3BV(board) === 8, `得到 ${calc3BV(board)}`)

  // 构造一个含空白区的盘：4×4，雷在 (0,0)，则 (1,1)~(3,3) 全 0
  const b2 = createBoard(4, 4, 1)
  const a2 = new Int8Array(16)
  for (let i = 0; i < 16; i++) a2[i] = 0
  a2[0] = -1
  a2[1] = 1
  a2[4] = 1
  a2[5] = 1
  b2.adjacent = a2
  b2.seeded = true
  // 空白连通块 1 个，数字格 1/4/5 都在块边界已覆盖 → 3BV = 1
  check('AC-16 单片空白区 3BV = 1', calc3BV(b2) === 1, `得到 ${calc3BV(b2)}`)
}

/* ---------- 撤销 ---------- */
{
  const e = new GameEngine()
  e.start({ cols: 9, rows: 9, mines: 10, noGuess: false })
  e.seed = 2026001
  e.seedBoard(40)
  const before = countRevealed(e.board)
  const idx = e.board.state.findIndex((s) => s === CELL.HIDDEN && e.board.adjacent[s] !== -1)
  e.reveal(idx)
  const after = countRevealed(e.board)
  const undone = e.undo()
  const restored = countRevealed(e.board)
  check('撤销 可回滚盘面', undone && restored === before, `before=${before} after=${after} restored=${restored}`)
  check('撤销 标记 assisted', e.assisted === true)
  check('撤销 额度用尽后不可再用', e.undo() === false)
}

/* ---------- 序列化/反序列化 ---------- */
{
  const e = new GameEngine()
  e.start({ cols: 9, rows: 9, mines: 10, noGuess: true })
  e.seedBoard(40)
  const idx = e.board.state.findIndex((s) => s === CELL.HIDDEN)
  e.reveal(idx)
  const snapshot = e.serialize()
  const restored = GameEngine.deserialize(JSON.parse(JSON.stringify(snapshot)))
  check('AC-15 序列化恢复盘面一致', restored && countRevealed(restored.board) === countRevealed(e.board))
  check('AC-15 恢复后计时保留', restored && Math.abs(restored.getElapsed() - e.getElapsed()) < 50)
  check('AC-15 恢复后 3BV 一致', restored && restored.threeBV === e.threeBV)
}

/* ---------- AC-05 插错旗 chording 必然踩雷（批量采样） ---------- */
{
  let tested = 0
  let boom = 0
  for (let s = 0; s < 40; s++) {
    const e = new GameEngine()
    e.start({ cols: 9, rows: 9, mines: 10, noGuess: false })
    e.seed = 3000000 + s
    const first = (40 + s) % 81
    e.seedBoard(first)
    e.reveal(first)
    const b = e.board
    for (let i = 0; i < b.state.length; i++) {
      if (b.state[i] !== CELL.REVEALED || b.adjacent[i] <= 0) continue
      const num = b.adjacent[i]
      const around = neighborsOf(b, i)
      const hiddenSafe = around.filter((n) => b.adjacent[n] !== -1 && b.state[n] === CELL.HIDDEN)
      if (hiddenSafe.length < num) continue
      let placed = 0
      for (const n of hiddenSafe) {
        if (placed >= num) break
        b.state[n] = CELL.FLAGGED
        placed++
      }
      if (placed !== num) continue
      const res = e.chord(i)
      tested++
      if (res.lost) boom++
      break
    }
  }
  check('AC-05 错旗 chording 100% 踩雷', tested > 0 && boom === tested, `${boom}/${tested}`)
}

/* ---------- 结果 ---------- */
console.log(`\n通过 ${pass} 项，失败 ${fail} 项`)
if (fail > 0) {
  console.log('\n失败明细：')
  for (const f of failures) console.log('  ✗ ' + f)
  process.exit(1)
}
console.log('全部通过')