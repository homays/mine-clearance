/**
 * 通关路径自测：验证 win 判定、统计写入、撤销隔离
 * 运行：node scripts/wintest.mjs
 */
import { GameEngine } from '../src/game/engine.js'
import { applyResult, isRankable } from '../src/game/format.js'
import { emptyStat } from '../src/game/storage.js'
import { CELL, LEVELS } from '../src/game/constants.js'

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

/* ---------- 完整通关 ---------- */
{
  const cfg = LEVELS.beginner
  const e = new GameEngine()
  e.start({ ...cfg, noGuess: true })
  e.seedBoard(40)
  check('首点布雷成功', e.phase === 'playing')

  // 逐个翻开所有非雷格
  const total = cfg.cols * cfg.rows
  for (let i = 0; i < total; i++) {
    if (e.phase === 'won') break
    if (e.board.adjacent[i] !== -1 && e.board.state[i] === CELL.HIDDEN) {
      e.reveal(i)
    }
  }

  check('翻开所有非雷格后胜利', e.phase === 'won', `phase=${e.phase}`)

  let hidden = 0
  let flags = 0
  for (let i = 0; i < total; i++) {
    if (e.board.state[i] === CELL.HIDDEN) hidden++
    if (e.board.state[i] === CELL.FLAGGED) flags++
  }
  check('胜利后无未翻开格', hidden === 0, `hidden=${hidden}`)
  check('胜利后全部雷已插旗', flags === cfg.mines, `flags=${flags}`)

  const s = e.getStats()
  check('胜利时计时已停止', !e.running)
  check('3BV 计算非零', s.threeBV > 0, `3BV=${s.threeBV}`)
  // 程序瞬间通关，用时 < 0.5s 时按设计将 3BV/s 置 0（避免分母趋 0 溢出）
  check(
    '用时过短时 3BV/s 按设计置 0',
    s.seconds < 0.5 ? s.bvPerSec === 0 : s.bvPerSec > 0,
    `seconds=${s.seconds.toFixed(3)}, bvPerSec=${s.bvPerSec}`
  )
  check('准确率在 0~1 之间', s.accuracy > 0 && s.accuracy <= 1, `acc=${s.accuracy}`)
}

/* ---------- 未使用撤销的成绩应可计入 ---------- */
{
  const e = new GameEngine()
  e.start({ ...LEVELS.beginner, noGuess: true })
  e.seedBoard(40)
  const total = 81
  for (let i = 0; i < total; i++) {
    if (e.phase === 'won') break
    if (e.board.adjacent[i] !== -1 && e.board.state[i] === CELL.HIDDEN) e.reveal(i)
  }
  const s = { ...e.getStats(), mines: e.mines }
  check('干净通关 stats.assisted=false', s.assisted === false)
  check('干净通关 stats.hinted=false', s.hinted === false)
  check('isRankable 对干净通关返回 true', isRankable(null, s) === true)

  const { stats, records } = applyResult(emptyStat(), s)
  check('首次通关写入最佳时间', stats.bestTime === Math.round(s.seconds * 1000) / 1000)
  check('首次通关记录新纪录', records.bestTime === true)
  check('胜场 +1', stats.wins === 1)
  check('连胜变为 1', stats.streak === 1)
}

/* ---------- 使用撤销的局不可计入 ---------- */
{
  const e = new GameEngine()
  e.start({ ...LEVELS.beginner, noGuess: true })
  e.seedBoard(40)
  // 制造一次操作再撤销
  const idx = e.board.state.findIndex(
    (st, i) => st === CELL.HIDDEN && e.board.adjacent[i] !== -1
  )
  e.reveal(idx)
  e.undo()

  const total = 81
  for (let i = 0; i < total; i++) {
    if (e.phase === 'won') break
    if (e.board.adjacent[i] !== -1 && e.board.state[i] === CELL.HIDDEN) e.reveal(i)
  }
  const s = { ...e.getStats(), mines: e.mines }
  check('使用撤销后 assisted=true', s.assisted === true)
  check('isRankable 对应撤销局返回 false', isRankable(null, s) === false)

  const { stats, records } = applyResult(emptyStat(), s)
  check('撤销局不写最佳时间', stats.bestTime === null)
  check('撤销局不计新纪录', records.bestTime === false)
  check('撤销局不计连胜', stats.streak === 0)
  check('撤销局仍计完成局数', stats.wins === 1)
}

/* ---------- 失败清零连胜 ---------- */
{
  const prev = { ...emptyStat(), streak: 5, maxStreak: 5, wins: 5 }
  const { stats } = applyResult(prev, { phase: 'lost', assisted: false, hinted: false })
  check('失败后连胜归零', stats.streak === 0)
  check('失败后最高连胜保留', stats.maxStreak === 5)
  check('失败后败场 +1', stats.losses === 1)
}

/* ---------- 三档难度都能通关（无猜模式） ---------- */
for (const key of ['beginner', 'intermediate', 'expert']) {
  const cfg = LEVELS[key]
  const e = new GameEngine()
  e.start({ ...cfg, noGuess: true })
  const first = Math.floor((cfg.cols * cfg.rows) / 2)
  e.seedBoard(first)
  const total = cfg.cols * cfg.rows
  for (let i = 0; i < total; i++) {
    if (e.phase === 'won') break
    if (e.board.adjacent[i] !== -1 && e.board.state[i] === CELL.HIDDEN) e.reveal(i)
  }
  check(`${cfg.name}盘可完整通关`, e.phase === 'won', `phase=${e.phase}, 3BV=${e.threeBV}`)
  check(`${cfg.name}盘降级标记正常`, typeof e.degraded === 'boolean')
}

console.log(`\n通过 ${pass} 项，失败 ${fail} 项`)
if (fail > 0) process.exit(1)
console.log('全部通过')