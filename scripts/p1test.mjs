/**
 * P1 功能自测：问号标记、NF 禁旗、提示、自定义难度
 * 运行：node scripts/p1test.mjs
 */
import { GameEngine } from '../src/game/engine.js'
import { neighborsOf } from '../src/game/board.js'
import { findDeduction } from '../src/game/solver.js'
import { CELL, maxMinesFor, CUSTOM_LIMIT, statKey } from '../src/game/constants.js'
import { normalizeCustom, defaultSettings } from '../src/game/storage.js'
import { resolveTheme, applyTheme, THEME_OPTIONS } from '../src/game/theme.js'
import { applyResult, isRankable } from '../src/game/format.js'
import { emptyStat } from '../src/game/storage.js'

let pass = 0
let fail = 0

function check(name, cond, detail = '') {
  if (cond) {
    pass++
    console.log('  ✓ ' + name)
  } else {
    fail++
    console.log('  ✗ ' + name + (detail ? ' — ' + detail : ''))
  }
}

/* ================= 问号标记（F-18） ================= */
console.log('\n[问号标记]')
{
  const e = new GameEngine()
  e.start({ cols: 9, rows: 9, mines: 10, noGuess: false, useQuestion: true })
  e.seed = 2026001
  e.seedBoard(40)
  e.reveal(40)

  // 找一个未翻开的格子
  const idx = e.board.state.findIndex((s) => s === CELL.HIDDEN)
  check('存在未翻开格用于测试', idx >= 0)

  const f0 = e.flags
  e.toggleFlag(idx)
  check('第一次右键 → 旗', e.board.state[idx] === CELL.FLAGGED, `state=${e.board.state[idx]}`)
  check('插旗后 flag 计数 +1', e.flags === f0 + 1)

  e.toggleFlag(idx)
  check('第二次右键 → 问号', e.board.state[idx] === CELL.QUESTION, `state=${e.board.state[idx]}`)
  check('问号不计入 flag 计数', e.flags === f0, `flags=${e.flags}`)

  e.toggleFlag(idx)
  check('第三次右键 → 空白', e.board.state[idx] === CELL.HIDDEN, `state=${e.board.state[idx]}`)

  // 未开问号时只做两态
  const e2 = new GameEngine()
  e2.start({ cols: 9, rows: 9, mines: 10, noGuess: false, useQuestion: false })
  e2.seed = 2026001
  e2.seedBoard(40)
  e2.reveal(40)
  const i2 = e2.board.state.findIndex((s) => s === CELL.HIDDEN)
  e2.toggleFlag(i2)
  e2.toggleFlag(i2)
  check('关闭问号时两态：旗 → 空白', e2.board.state[i2] === CELL.HIDDEN)

  // 问号格可被左键翻开
  const e3 = new GameEngine()
  e3.start({ cols: 9, rows: 9, mines: 10, noGuess: false, useQuestion: true })
  e3.seed = 2026001
  e3.seedBoard(40)
  e3.reveal(40)
  const i3 = e3.board.state.findIndex((s) => s === CELL.HIDDEN && e3.board.adjacent[s] !== -1)
  e3.toggleFlag(i3)
  e3.toggleFlag(i3) // → 问号
  const before = e3.board.state[i3]
  e3.reveal(i3)
  check(
    '问号格可被左键翻开',
    before === CELL.QUESTION && e3.board.state[i3] === CELL.REVEALED,
    `before=${before} after=${e3.board.state[i3]}`
  )

  // 问号格会被 chording 展开
  const e4 = new GameEngine()
  e4.start({ cols: 9, rows: 9, mines: 10, noGuess: false, useQuestion: true })
  e4.seed = 2026001
  e4.seedBoard(40)
  e4.reveal(40)
  const b4 = e4.board
  // 找可 chord 的数字格
  let t = -1
  for (let i = 0; i < b4.state.length; i++) {
    if (b4.state[i] !== CELL.REVEALED || b4.adjacent[i] <= 0) continue
    const around = neighborsOf(b4, i)
    if (around.some((n) => b4.adjacent[n] !== -1 && b4.state[n] === CELL.HIDDEN)) {
      t = i
      break
    }
  }
  if (t >= 0) {
    const around = neighborsOf(b4, t)
    // 正确插旗
    for (const n of around) if (b4.adjacent[n] === -1) b4.state[n] = CELL.FLAGGED
    // 把一个安全未翻开格设成问号
    const safe = around.find((n) => b4.adjacent[n] !== -1 && b4.state[n] === CELL.HIDDEN)
    if (safe !== undefined) {
      b4.state[safe] = CELL.QUESTION
      const res = e4.chord(t)
      check(
        '问号格会被 chording 展开',
        res.changed === true && b4.state[safe] === CELL.REVEALED,
        `state=${b4.state[safe]}`
      )
    } else {
      check('问号 chording 场景构造（跳过）', true)
    }
  }
}

/* ================= NF 禁旗（F-20） ================= */
console.log('\n[NF 禁旗]')
{
  const e = new GameEngine()
  e.start({ cols: 9, rows: 9, mines: 10, noGuess: false, noFlag: true })
  e.seed = 2026001
  e.seedBoard(40)
  e.reveal(40)

  const idx = e.board.state.findIndex((s) => s === CELL.HIDDEN)
  const res = e.toggleFlag(idx)
  check('NF 模式右键被拒绝', res.changed === false && res.disabled === true)
  check('NF 模式格子状态未变', e.board.state[idx] === CELL.HIDDEN)
  check('NF 模式 flag 计数不变', e.flags === 0)

  // NF 仍可正常翻开
  const before = e.board.state.filter((s) => s === CELL.REVEALED).length
  const safeIdx = e.board.state.findIndex((s) => s === CELL.HIDDEN && e.board.adjacent[s] !== -1)
  e.reveal(safeIdx)
  const after = e.board.state.filter((s) => s === CELL.REVEALED).length
  check('NF 模式仍可翻开推进', after > before, `before=${before} after=${after}`)

  // 不插旗也能通关
  const e2 = new GameEngine()
  e2.start({ cols: 9, rows: 9, mines: 10, noGuess: true, noFlag: true })
  e2.seedBoard(40)
  for (let i = 0; i < 81; i++) {
    if (e2.phase === 'won') break
    if (e2.board.adjacent[i] !== -1 && e2.board.state[i] === CELL.HIDDEN) e2.reveal(i)
  }
  check('NF 模式不插旗也能通关', e2.phase === 'won', `phase=${e2.phase}`)
  check('NF 成绩单独分表键', statKey('beginner', true) === 'nf:beginner')
  check('标准玩法分表键', statKey('beginner', false) === 'beginner')
}

/* ================= 提示（F-19） ================= */
console.log('\n[提示]')
{
  const e = new GameEngine()
  e.start({ cols: 9, rows: 9, mines: 10, noGuess: true })
  e.seed = 2026001
  e.seedBoard(40)
  e.reveal(40)

  const before = e.hinted
  const found = e.hint()
  check('提示返回结果或明确为空', found === null || typeof found.index === 'number')
  if (found) {
    check('提示标记 hinted=true', e.hinted === true && before === false)
    check('提示类型合法', found.kind === 'safe' || found.kind === 'mine', `kind=${found.kind}`)
    // 校验提示结论正确
    if (found.kind === 'safe') {
      check('提示的"安全格"确实不是雷', e.board.adjacent[found.index] !== -1)
    } else {
      check('提示的"雷格"确实是雷', e.board.adjacent[found.index] === -1)
    }
    // 使用提示后不计最佳成绩
    const s = { ...e.getStats(), mines: e.mines }
    check('使用提示后 isRankable=false', isRankable(null, s) === false)
  } else {
    check('提示为空时 hinted 不应被标记', e.hinted === false)
  }

  // 逐个验证：多盘首点后提示结论都正确
  let hintCount = 0
  let wrong = 0
  for (let s = 0; s < 30; s++) {
    const g = new GameEngine()
    g.start({ cols: 9, rows: 9, mines: 10, noGuess: true })
    g.seed = 5000000 + s
    g.seedBoard(40)
    g.reveal(40)
    const r = g.hint()
    if (!r) continue
    hintCount++
    if (r.kind === 'safe' && g.board.adjacent[r.index] === -1) wrong++
    if (r.kind === 'mine' && g.board.adjacent[r.index] !== -1) wrong++
  }
  check('30 盘提示结论零错误', wrong === 0 && hintCount > 0, `提示${hintCount}次，错误${wrong}次`)

  // 已结束的局不能提示
  const e3 = new GameEngine()
  e3.start({ cols: 9, rows: 9, mines: 10, noGuess: false })
  e3.seed = 2026001
  e3.seedBoard(40)
  const mineIdx = e3.board.adjacent.findIndex((v) => v === -1)
  e3.reveal(mineIdx)
  check('失败后提示返回 null', e3.hint() === null, `phase=${e3.phase}`)
}

/* ================= 自定义难度（F-16） ================= */
console.log('\n[自定义难度]')
{
  // 参数收敛
  const c1 = normalizeCustom({ cols: 5, rows: 5, mines: 999 })
  check('雷数超上限被收敛', c1.mines === maxMinesFor(5, 5), `${c1.mines} vs ${maxMinesFor(5, 5)}`)

  const c2 = normalizeCustom({ cols: 999, rows: 999, mines: 10 })
  check('尺寸超上限被收敛', c2.cols === CUSTOM_LIMIT.cols.max && c2.rows === CUSTOM_LIMIT.rows.max)

  const c3 = normalizeCustom({ cols: 1, rows: 1, mines: -3 })
  check(
    '尺寸过小被收敛到下限',
    c3.cols === CUSTOM_LIMIT.cols.min && c3.rows === CUSTOM_LIMIT.rows.min
  )
  check('雷数下限为 1', c3.mines >= 1)

  const c4 = normalizeCustom(null)
  check('空参数回退默认', c4.cols === 16 && c4.rows === 16 && c4.mines === 40)

  // 上限公式保证首点安全
  for (const [cols, rows] of [
    [5, 5],
    [9, 9],
    [16, 16],
    [30, 16],
    [30, 24]
  ]) {
    const upper = maxMinesFor(cols, rows)
    const e = new GameEngine()
    e.start({ cols, rows, mines: upper, noGuess: false, custom: true })
    const ok = e.seedBoard(Math.floor((cols * rows) / 2))
    check(`${cols}×${rows} 用最大雷数 ${upper} 可正常布雷`, ok === true)
  }

  // 超上限时布雷失败，UI 应拒绝开局（E-01）
  const e2 = new GameEngine()
  const total = 25
  e2.start({ cols: 5, rows: 5, mines: total - 1, noGuess: false, custom: true })
  const center = Math.floor(total / 2)
  const ok = e2.seedBoard(center)
  check('雷数过多时布雷被拒绝（不静默失败）', ok === false, `ok=${ok}`)

  // 自定义盘不记最佳成绩
  const s = {
    phase: 'won',
    seconds: 10,
    threeBV: 20,
    bvPerSec: 2,
    ioe: 1,
    accuracy: 1,
    assisted: false,
    hinted: false,
    mines: 40,
    custom: true
  }
  check('自定义盘 isRankable=false', isRankable(null, s) === false)
  const { stats, records } = applyResult(emptyStat(), s)
  check('自定义盘不写最佳时间', stats.bestTime === null && records.bestTime === false)
  check('自定义盘仍计完成局数', stats.wins === 1)
  check('自定义分表键为 custom', statKey('custom', false) === 'custom')
}

/* ================= 序列化兼容新字段 ================= */
console.log('\n[序列化]')
{
  const e = new GameEngine()
  e.start({
    cols: 12,
    rows: 10,
    mines: 20,
    noGuess: true,
    noFlag: false,
    useQuestion: true,
    custom: true
  })
  e.seedBoard(40)
  // 必须先翻开一片，才会产生可推理的数字格；否则 hint() 无格可推，返回 null 是正确行为
  e.reveal(40)
  check('翻开后进入 playing', e.phase === 'playing')

  // 循环翻格直到提示能给出结论，确保 hinted 真的被置位
  let hintedSet = false
  for (let i = 0; i < 120 && !hintedSet; i++) {
    if (e.phase !== 'playing') break
    const r0 = e.hint()
    if (r0) {
      hintedSet = true
      break
    }
    // 无提示可用时，点开一个确定安全的格继续推进
    const next = e.board.state.findIndex(
      (s, k) => s === CELL.HIDDEN && e.board.adjacent[k] !== -1
    )
    if (next < 0) break
    e.reveal(next)
  }
  check('测试前提：提示已被使用过', hintedSet === true || e.hinted === true, `hinted=${e.hinted}`)

  const snap = JSON.parse(JSON.stringify(e.serialize()))
  const r = GameEngine.deserialize(snap)
  check('恢复后 useQuestion 保留', r.useQuestion === true)
  check('恢复后 custom 保留', r.custom === true)
  check('恢复后 noFlag 保留', r.noFlag === false)
  check('恢复后 hinted 与快照一致', r.hinted === snap.hinted, `r=${r.hinted} snap=${snap.hinted}`)
  check('恢复后盘面尺寸一致', r.cols === 12 && r.rows === 10 && r.mines === 20)
}

/* ================= 主题（暗黑 / 光亮） ================= */
console.log('\n[主题]')
{
  check('主题选项含三档', THEME_OPTIONS.length === 3)
  check(
    '主题选项键值正确',
    THEME_OPTIONS.map((o) => o.key).join(',') === 'auto,light,dark'
  )
  check('显式光亮解析为 light', resolveTheme('light') === 'light')
  check('显式暗黑解析为 dark', resolveTheme('dark') === 'dark')
  // Node 环境无 matchMedia，systemPrefersDark 返回 false → auto 解析为 light
  check('auto 无系统偏好时回退 light', resolveTheme('auto') === 'light')
  check('非法值回退（fallback 到 auto 逻辑）', resolveTheme(undefined) === 'light')
  check('applyTheme 无 DOM 时返回解析值', applyTheme('dark') === 'dark')

  // 设置持久化：主题字段默认与校验
  check('默认主题为 auto', defaultSettings().theme === 'auto')
}

console.log(`\n通过 ${pass} 项，失败 ${fail} 项`)
if (fail > 0) process.exit(1)
console.log('全部通过')