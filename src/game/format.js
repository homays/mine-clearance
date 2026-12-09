/**
 * 数值格式化与成绩更新
 */

/** 计时显示：三位补零，超 999 截断（E-13），结算用 1 位小数 */
export function formatTimer(ms) {
  const total = Math.floor(ms / 1000)
  if (total > 999) return '999'
  return String(total).padStart(3, '0')
}

/** 结算用秒数：保留 1 位小数 */
export function formatSeconds(ms) {
  return (ms / 1000).toFixed(1)
}

/** 剩余雷数：可有负号，最小宽度 3 */
export function formatCount(n) {
  if (n < 0) return '-' + String(Math.min(Math.abs(n), 99)).padStart(2, '0')
  return String(Math.min(n, 999)).padStart(3, '0')
}

export function formatRatio(v, digits = 2) {
  if (!Number.isFinite(v) || v <= 0) return '--'
  return v.toFixed(digits)
}

export function formatPercent(v) {
  if (!Number.isFinite(v) || v <= 0) return '--'
  return Math.round(v * 100) + '%'
}

/**
 * 是否计入最佳成绩与连胜（文档 13.2 排除规则）
 *
 * 排除项：使用撤销、使用提示、0 雷盘、自定义盘面。
 * 自定义盘面尺寸与雷数由玩家自定，彼此不可比，只记完成局数。
 */
export function isRankable(stats, engineStats) {
  if (engineStats.phase !== 'won') return false
  if (engineStats.assisted) return false
  if (engineStats.hinted) return false
  if (engineStats.mines === 0) return false
  if (engineStats.custom) return false
  return true
}

const round = (v, d = 3) => Math.round(v * 10 ** d) / 10 ** d

/**
 * 更新某难度的统计，返回 { stats, records }
 * records = { bestTime: bool, bestBvPerSec: bool } 用于结算页展示"新纪录"
 */
export function applyResult(prev, engineStats) {
  const s = normalize(prev)
  const rankable = isRankable(s, engineStats)
  const records = { bestTime: false, bestBvPerSec: false }

  if (engineStats.phase === 'won') {
    s.wins++
    if (rankable) {
      s.streak++
      s.maxStreak = Math.max(s.maxStreak, s.streak)
      if (s.bestTime === null || engineStats.seconds < s.bestTime) {
        s.bestTime = round(engineStats.seconds, 3)
        records.bestTime = true
      }
      if (s.bestBvPerSec === null || engineStats.bvPerSec > s.bestBvPerSec) {
        s.bestBvPerSec = round(engineStats.bvPerSec, 4)
        records.bestBvPerSec = true
      }
    }
    s.avgBvSum += engineStats.threeBV
    s.avgBvCount++
  } else if (engineStats.phase === 'lost') {
    s.losses++
    s.streak = 0
  }

  return { stats: s, records }
}

function normalize(prev) {
  const s = emptyLike()
  if (!prev) return s
  return {
    wins: prev.wins || 0,
    losses: prev.losses || 0,
    bestTime: prev.bestTime ?? null,
    bestBvPerSec: prev.bestBvPerSec ?? null,
    streak: prev.streak || 0,
    maxStreak: prev.maxStreak || 0,
    avgBvSum: prev.avgBvSum || 0,
    avgBvCount: prev.avgBvCount || 0
  }
}

function emptyLike() {
  return {
    wins: 0,
    losses: 0,
    bestTime: null,
    bestBvPerSec: null,
    streak: 0,
    maxStreak: 0,
    avgBvSum: 0,
    avgBvCount: 0
  }
}

export function winRate(s) {
  const total = s.wins + s.losses
  return total > 0 ? s.wins / total : 0
}