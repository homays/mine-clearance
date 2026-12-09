/**
 * 本地存储封装
 *
 * uTools 环境下用 utools.dbStorage（持久、跟随用户），
 * 浏览器/开发环境降级到 localStorage。
 * 读写均做 try/catch + 逐字段校验，损坏数据不阻塞启动（E-06）。
 */
import {
  STORE_KEYS,
  SCHEMA_VERSION,
  LEVELS,
  LEVEL_ORDER,
  CUSTOM_DEFAULT,
  CUSTOM_LIMIT,
  maxMinesFor
} from './constants.js'

const hasUtools = () => typeof window !== 'undefined' && window.utools && window.utools.dbStorage

function rawGet(key) {
  try {
    if (hasUtools()) return window.utools.dbStorage.getItem(key)
    const v = localStorage.getItem(key)
    return v ? JSON.parse(v) : null
  } catch (err) {
    console.warn('[storage] read failed', key, err)
    return null
  }
}

function rawSet(key, value) {
  try {
    if (hasUtools()) {
      window.utools.dbStorage.setItem(key, value)
    } else {
      localStorage.setItem(key, JSON.stringify(value))
    }
    return true
  } catch (err) {
    console.warn('[storage] write failed', key, err)
    return false
  }
}

const num = (v, def) => (typeof v === 'number' && Number.isFinite(v) ? v : def)
const bool = (v, def) => (typeof v === 'boolean' ? v : def)

/** 每个难度的默认统计结构 */
export function emptyStat() {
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

function normalizeStat(raw) {
  const s = emptyStat()
  if (!raw || typeof raw !== 'object') return s
  s.wins = Math.max(0, Math.floor(num(raw.wins, 0)))
  s.losses = Math.max(0, Math.floor(num(raw.losses, 0)))
  s.bestTime = typeof raw.bestTime === 'number' && raw.bestTime > 0 ? raw.bestTime : null
  s.bestBvPerSec =
    typeof raw.bestBvPerSec === 'number' && raw.bestBvPerSec > 0 ? raw.bestBvPerSec : null
  s.streak = Math.max(0, Math.floor(num(raw.streak, 0)))
  s.maxStreak = Math.max(0, Math.floor(num(raw.maxStreak, 0)))
  s.avgBvSum = Math.max(0, num(raw.avgBvSum, 0))
  s.avgBvCount = Math.max(0, Math.floor(num(raw.avgBvCount, 0)))
  return s
}

/** 读取统计（按难度 + NF 玩法分表，自定义盘单列） */
export function loadStats() {
  const raw = rawGet(STORE_KEYS.STATS)
  const out = {}
  for (const key of allKeys()) out[key] = emptyStat()
  if (!raw || typeof raw !== 'object') return out
  for (const key of allKeys()) {
    out[key] = normalizeStat(raw[key])
  }
  return out
}

/** 统计表键集合：三档 × (标准/NF) + 自定义 */
function allKeys() {
  const keys = []
  for (const lv of LEVEL_ORDER) {
    keys.push(lv)
    keys.push(`nf:${lv}`)
  }
  keys.push('custom')
  return keys
}

export function saveStats(stats) {
  return rawSet(STORE_KEYS.STATS, { schemaVersion: SCHEMA_VERSION, ...stats })
}

/** 设置默认值 */
export function defaultSettings() {
  return {
    level: 'beginner',
    noGuess: true,
    sound: false,
    showFormula: true,
    /** 是否启用问号标记（右键三态） */
    useQuestion: false,
    /** NF 禁旗模式：右键失效，只比左键 */
    noFlag: false,
    /** 自定义难度参数 */
    custom: { ...CUSTOM_DEFAULT },
    /** 主题：auto 跟随系统 / light 浅色 / dark 深色 */
    theme: 'auto'
  }
}

/** 校验并收敛自定义参数到合法区间（E-07 / AC-18） */
export function normalizeCustom(raw) {
  const c = raw && typeof raw === 'object' ? raw : {}
  const clamp = (v, lo, hi, def) => {
    const n = Math.floor(num(v, def))
    return Math.min(hi, Math.max(lo, n))
  }
  const cols = clamp(c.cols, CUSTOM_LIMIT.cols.min, CUSTOM_LIMIT.cols.max, CUSTOM_DEFAULT.cols)
  const rows = clamp(c.rows, CUSTOM_LIMIT.rows.min, CUSTOM_LIMIT.rows.max, CUSTOM_DEFAULT.rows)
  // 雷数上限依赖 cols/rows，必须先定尺寸再算上限
  const upper = maxMinesFor(cols, rows)
  const mines = clamp(c.mines, CUSTOM_LIMIT.minesMin, upper, Math.min(CUSTOM_DEFAULT.mines, upper))
  return { cols, rows, mines }
}

export function loadSettings() {
  const def = defaultSettings()
  const raw = rawGet(STORE_KEYS.SETTINGS)
  if (!raw || typeof raw !== 'object') return def
  const levelOk = raw.level === 'custom' || !!LEVELS[raw.level]
  return {
    level: levelOk ? raw.level : def.level,
    noGuess: bool(raw.noGuess, def.noGuess),
    sound: bool(raw.sound, def.sound),
    showFormula: bool(raw.showFormula, def.showFormula),
    useQuestion: bool(raw.useQuestion, def.useQuestion),
    noFlag: bool(raw.noFlag, def.noFlag),
    custom: normalizeCustom(raw.custom),
    theme: raw.theme === 'light' || raw.theme === 'dark' || raw.theme === 'auto' ? raw.theme : def.theme
  }
}

export function saveSettings(settings) {
  return rawSet(STORE_KEYS.SETTINGS, { schemaVersion: SCHEMA_VERSION, ...settings })
}

export function loadSession() {
  return rawGet(STORE_KEYS.SESSION)
}

export function saveSession(data) {
  return rawSet(STORE_KEYS.SESSION, { schemaVersion: SCHEMA_VERSION, ...data })
}

export function clearSession() {
  try {
    if (hasUtools()) window.utools.dbStorage.removeItem(STORE_KEYS.SESSION)
    else localStorage.removeItem(STORE_KEYS.SESSION)
  } catch (err) {
    console.warn('[storage] clear failed', err)
  }
}