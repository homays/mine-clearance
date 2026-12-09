/**
 * 全局常量与难度参数
 * 参数口径见《扫雷游戏_调研与产品设计.md》附录 A
 */

/** 格子状态 */
export const CELL = {
  HIDDEN: 0,
  REVEALED: 1,
  FLAGGED: 2,
  /** 问号标记：不计入旗数，不可被左键翻开，chording 时视同未翻开 */
  QUESTION: 3
}

/** 对局阶段 */
export const PHASE = {
  READY: 'ready',
  PLAYING: 'playing',
  WON: 'won',
  LOST: 'lost'
}

/** 经典三档难度 */
export const LEVELS = {
  beginner: { key: 'beginner', name: '初级', cols: 9, rows: 9, mines: 10 },
  intermediate: { key: 'intermediate', name: '中级', cols: 16, rows: 16, mines: 40 },
  expert: { key: 'expert', name: '高级', cols: 30, rows: 16, mines: 99 }
}

export const LEVEL_ORDER = ['beginner', 'intermediate', 'expert']

/** 自定义难度的边界（与 Windows 经典版一致） */
export const CUSTOM_LIMIT = {
  cols: { min: 5, max: 30 },
  rows: { min: 5, max: 24 },
  /** 雷数下限，0 雷无意义 */
  minesMin: 1
}

/** 自定义难度默认值 */
export const CUSTOM_DEFAULT = { cols: 16, rows: 16, mines: 40 }

/**
 * 自定义雷数上限
 * 首点需排除中心 3×3 区域后仍能放下所有雷（E-01 / AC-18），
 * 因此实际可用上限是 (cols-2)·(rows-2)；边界格会更宽松，取保守值。
 */
export function maxMinesFor(cols, rows) {
  return Math.max(1, (cols - 2) * (rows - 2))
}

/** 当前设置下解析出实际难度参数 */
export function resolveLevel(settings) {
  if (settings.level === 'custom') {
    const c = settings.custom || CUSTOM_DEFAULT
    return { key: 'custom', name: '自定义', cols: c.cols, rows: c.rows, mines: c.mines }
  }
  return LEVELS[settings.level] || LEVELS.beginner
}

/** 单元格尺寸区间（px），按可用空间自适应 */
export const CELL_MIN = 16
export const CELL_MAX = 36
export const CELL_DEFAULT = 28

/** 无猜模式最大重排次数，超限降级为标准盘 */
export const MAX_REGEN = 200

/** 每局撤销额度 */
export const UNDO_LIMIT = 1

/** 存档结构版本：新增问号/自定义/NF 后升到 2 */
export const SCHEMA_VERSION = 2

/** 存储键（不含小数点，兼容 uTools dbStorage） */
export const STORE_KEYS = {
  SETTINGS: 'minesweeper-settings',
  STATS: 'minesweeper-stats',
  SESSION: 'minesweeper-session'
}

/**
 * 成绩分表键
 * - 标准玩法按难度分表：beginner / intermediate / expert
 * - NF 禁旗单独一张表：nf:beginner 等（文档 13.2）
 * - 自定义难度盘面不可比，不记最佳成绩，仅记局数
 */
export function statKey(levelKey, noFlag) {
  if (levelKey === 'custom') return 'custom'
  return noFlag ? `nf:${levelKey}` : levelKey
}

/** 所有参与统计的键 */
export function allStatKeys() {
  const keys = []
  for (const lv of LEVEL_ORDER) {
    keys.push(lv)
    keys.push(`nf:${lv}`)
  }
  keys.push('custom')
  return keys
}