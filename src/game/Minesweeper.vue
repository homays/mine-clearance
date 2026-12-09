<script setup>
/**
 * 扫雷主页面
 *
 * 职责：把引擎状态映射到界面，处理键盘/指针输入、计时刷新、存档恢复
 * 交互契约见文档 5.1 / 11 / 12
 */
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import GameBoard from './GameBoard.vue'
import StatusBar from './StatusBar.vue'
import SettlePanel from './SettlePanel.vue'
import SettingsPanel from './SettingsPanel.vue'
import { GameEngine } from './engine'
import {
  CELL_DEFAULT,
  CELL_MAX,
  CELL_MIN,
  LEVELS,
  LEVEL_ORDER,
  PHASE,
  resolveLevel,
  statKey
} from './constants'
import {
  loadSettings,
  saveSettings,
  loadStats,
  saveStats,
  loadSession,
  saveSession,
  clearSession,
  emptyStat,
  normalizeCustom
} from './storage'
import { applyResult } from './format'
import { applyTheme, resolveTheme, onSystemThemeChange } from './theme'

const stageRef = ref(null)

const settings = reactive(loadSettings())
const stats = reactive(loadStats())

/* ---------------- 主题（深色 / 浅色 / 跟随系统） ---------------- */

/** 当前实际生效的主题（auto 已解析成 light/dark） */
const effectiveTheme = ref(resolveTheme(settings.theme))

/** 顶栏快捷按钮：显示"点了之后会变成什么" */
const themeToggleIcon = computed(() => (effectiveTheme.value === 'dark' ? 'sun' : 'moon'))
const themeToggleTitle = computed(() =>
  effectiveTheme.value === 'dark' ? '切换到浅色模式' : '切换到深色模式'
)

function syncTheme() {
  effectiveTheme.value = applyTheme(settings.theme)
}

/** 顶栏一键切换：在浅色与深色之间直接翻转，同时把设置改成固定值 */
function toggleTheme() {
  const next = effectiveTheme.value === 'dark' ? 'light' : 'dark'
  settings.theme = next
  saveSettings({ ...settings })
  syncTheme()
  pushToast(next === 'dark' ? '已切换到深色模式' : '已切换到浅色模式', 1600)
}

const engine = ref(new GameEngine())
const version = ref(0)
const elapsed = ref(0)
const cursor = ref(-1)
const cellSize = ref(CELL_DEFAULT)
const showSettings = ref(false)
const settleCollapsed = ref(false)
const records = ref({ bestTime: false, bestBvPerSec: false })
const toast = ref('')
const showHintTip = ref(false)
/** 提示高亮：索引 + 类型，点击或超时后清除 */
const hint = ref({ index: -1, kind: '' })
const invalidReason = ref('')

let ticker = null
let toastTimer = null
/** 提示高亮的自动消退定时器 */
let hintTimer = null
/** 首次引导条的自动隐藏定时器（与提示高亮无关，必须分开） */
let tipTimer = null
/** 失焦复查定时器 */
let blurTimer = null
/** 系统主题变化监听器的取消函数 */
let offSystemTheme = null
let resizeObserver = null

/** 强制刷新视图（引擎是普通对象，Vue 无法感知内部数组变化） */
const bump = () => {
  version.value++
}

const currentLevel = computed(() => settings.level)
/**
 * 注意：engine 是普通 JS 对象（非 reactive），其内部字段变更不会被 Vue 追踪。
 * 因此所有派生状态都必须显式依赖 version，否则 computed 会一直返回缓存值。
 */
const isFrozen = computed(() => {
  void version.value
  return engine.value.isOver || engine.value.paused
})
const phaseNow = computed(() => {
  void version.value
  return engine.value.phase
})
const statsNow = computed(() => {
  void version.value
  void elapsed.value // 依赖计时，保证 3BV/s 实时刷新
  return engine.value.getStats()
})
const showSettle = computed(() => {
  void version.value
  return engine.value.isOver
})
const isPaused = computed(() => {
  void version.value
  return engine.value.paused
})
const undoState = computed(() => {
  void version.value
  return { used: engine.value.undoUsed, allowed: engine.value.undoUsed < 1 }
})
const remainingMines = computed(() => {
  void version.value
  return engine.value.remainingMines
})
const threeBV = computed(() => {
  void version.value
  return engine.value.threeBV
})
/** 踩雷点与相关标注同样需要随 version 变化重新取值 */
const detonated = computed(() => {
  void version.value
  return engine.value.detonated
})
const boomCause = computed(() => {
  void version.value
  return engine.value.boomCause
})
const wrongFlags = computed(() => {
  void version.value
  return engine.value.wrongFlags
})
const isLost = computed(() => {
  void version.value
  return engine.value.phase === PHASE.LOST
})

/** 当前难度参数（含自定义） */
const levelInfo = computed(() => resolveLevel(settings))


/** 顶栏难度切换的二次确认 */
const pendingLevel = ref('')
const showConfirm = computed(() => !!pendingLevel.value)

function pushToast(text, duration = 2000) {
  toast.value = text
  if (toastTimer) clearTimeout(toastTimer)
  toastTimer = setTimeout(() => {
    toast.value = ''
  }, duration)
}

/* ---------------- 局生命周期 ---------------- */

function newGame() {
  const cfg = resolveLevel(settings)
  engine.value.start({
    cols: cfg.cols,
    rows: cfg.rows,
    mines: cfg.mines,
    noGuess: settings.noGuess,
    noFlag: settings.noFlag,
    useQuestion: settings.useQuestion,
    custom: cfg.key === 'custom'
  })
  settleCollapsed.value = false
  records.value = { bestTime: false, bestBvPerSec: false }
  cursor.value = Math.floor((cfg.cols * cfg.rows) / 2)
  elapsed.value = 0
  invalidReason.value = ''
  clearSession()
  bump()
  measureCell()
}

function restart() {
  newGame()
}

/* ---------------- 计时 ---------------- */

function startTicker() {
  stopTicker()
  ticker = setInterval(() => {
    const e = engine.value
    if (e.phase === PHASE.PLAYING && !e.paused) {
      elapsed.value = e.getElapsed()
    }
  }, 100)
}

function stopTicker() {
  if (ticker) clearInterval(ticker)
  ticker = null
}

/* ---------------- 操作入口 ---------------- */

function onReveal(i) {
  if (isFrozen.value) return
  const res = engine.value.reveal(i)
  if (res.invalid) {
    invalidReason.value = '雷数过多，首点周围无法清空，请调整难度'
    pushToast(invalidReason.value, 3000)
    return
  }
  afterAction()
}

function onFlag(i) {
  if (isFrozen.value) return
  const res = engine.value.toggleFlag(i)
  if (res.disabled) {
    pushToast('禁旗模式已开启，右键不可用；可在设置中关闭', 2600)
    return
  }
  if (!res.changed) return
  afterAction()
}

function onChord(i) {
  if (isFrozen.value) return
  const res = engine.value.chord(i)
  if (!res.changed) return
  afterAction()
}

function afterAction() {
  clearHint()
  bump()
  const e = engine.value
  if (e.isOver) {
    finishRound()
  } else {
    elapsed.value = e.getElapsed()
    persistSession()
  }
}

/** 结算落盘：更新统计 + 清理会话 */
function finishRound() {
  try {
    const s = engine.value.getStats()
    // NF 玩法与标准玩法分表，自定义盘单独一列（文档 13.2）
    const isCustom = engine.value.custom
    const key = statKey(settings.level, engine.value.noFlag)
    const prev = stats[key] || emptyStat()
    const { stats: next, records: rec } = applyResult(prev, {
      ...s,
      mines: engine.value.mines,
      custom: isCustom
    })
    stats[key] = next
    saveStats({ ...stats })
    records.value = rec
    clearSession()
  } catch (err) {
    // 结算统计失败不应阻断面板展示（E-06）
    console.error('[settle] 统计写入失败', err)
  } finally {
    stopTicker()
    elapsed.value = engine.value.getElapsed()
    settleCollapsed.value = false
    bump()
  }
}

/* ---------------- 撤销 ---------------- */

function undo() {
  const e = engine.value
  if (isFrozen.value) {
    pushToast('本局已结束，无法撤销')
    return
  }
  if (!e.undo()) {
    pushToast('本局撤销次数已用完')
    return
  }
  bump()
  elapsed.value = e.getElapsed()
  startTicker()
  persistSession()
  pushToast('已撤销一步，本局不计入最佳成绩')
}

/* ---------------- 提示（F-19） ---------------- */

function requestHint() {
  const e = engine.value
  if (e.phase !== PHASE.PLAYING) {
    pushToast('对局进行中才能使用提示')
    return
  }
  const found = e.hint()
  if (!found) {
    pushToast('当前局面没有可直接推理的格子，试着换个数字看看')
    return
  }
  hint.value = { index: found.index, kind: found.kind }
  bump()
  persistSession()
  pushToast(
    found.kind === 'safe' ? '这是安全的格子，可以点开' : '这格是雷，可以插旗',
    2200
  )
  // 提示保留到玩家下一次操作（afterAction 里 clearHint），
  // 不做自动消退——否则玩家还没看到就消失了
  if (hintTimer) clearTimeout(hintTimer)
}

function clearHint() {
  if (hint.value.index < 0) return
  hint.value = { index: -1, kind: '' }
  if (hintTimer) clearTimeout(hintTimer)
}

/* ---------------- 暂停 ---------------- */

function togglePause() {
  const e = engine.value
  if (e.phase !== PHASE.PLAYING) return
  if (e.paused) {
    e.resume()
  } else {
    e.pause()
  }
  bump()
}

/* ---------------- 难度切换 ---------------- */

function requestLevel(key) {
  if (key === settings.level) return
  const e = engine.value
  if (e.phase === PHASE.PLAYING && !e.isOver) {
    pendingLevel.value = key
    return
  }
  applyLevel(key)
}

function applyLevel(key) {
  settings.level = key
  saveSettings({ ...settings })
  pendingLevel.value = ''
  newGame()
}

/** 应用自定义难度并以该参数开局（F-16） */
function applyCustom(cfg) {
  const safe = normalizeCustom(cfg)
  const wasPlaying = engine.value.phase === PHASE.PLAYING && !engine.value.isOver
  settings.custom = safe
  settings.level = 'custom'
  saveSettings({ ...settings })
  pendingLevel.value = ''
  showSettings.value = false
  newGame()
  pushToast(
    wasPlaying
      ? `已按新参数重新开局：${safe.cols}×${safe.rows}，${safe.mines} 雷`
      : `已开局：${safe.cols}×${safe.rows}，${safe.mines} 雷`,
    2600
  )
}

function cancelLevel() {
  pendingLevel.value = ''
}

/* ---------------- 设置 ---------------- */

function updateSetting(patch) {
  // 禁旗模式与问号标记互斥：问号是右键功能，禁旗后右键完全失效
  if (patch.noFlag === true && settings.useQuestion) {
    patch = { ...patch, useQuestion: false }
    pushToast('禁旗模式下右键失效，已同时关闭问号标记', 3000)
  }
  if (patch.useQuestion === true && settings.noFlag) {
    pushToast('请先关闭禁旗模式，问号标记依赖右键', 3000)
    return
  }

  Object.assign(settings, patch)
  saveSettings({ ...settings })
  const after = '下一局生效'
  if ('noGuess' in patch) {
    pushToast(patch.noGuess ? `已开启无猜模式，${after}` : `已切换为标准随机，${after}`)
  } else if ('noFlag' in patch) {
    pushToast(patch.noFlag ? `已开启禁旗模式，成绩单独记录，${after}` : `已关闭禁旗模式，${after}`)
  } else if ('useQuestion' in patch) {
    pushToast(patch.useQuestion ? `已开启问号标记，${after}` : `已关闭问号标记，${after}`)
  }
}

function resetStats() {
  // 覆盖标准、NF、自定义全部分表
  for (const key of Object.keys(stats)) stats[key] = emptyStat()
  saveStats({ ...stats })
  pushToast('成绩已清除')
}

/* ---------------- 尺寸自适应（E-08） ---------------- */

function measureCell() {
  const el = stageRef.value
  if (!el) return
  const rect = el.getBoundingClientRect()
  const { cols, rows } = engine.value
  if (!cols || !rows) return
  const availW = rect.width - 24
  const availH = rect.height - 20
  const byW = Math.floor((availW - cols) / cols)
  const byH = Math.floor((availH - rows) / rows)
  const size = Math.min(byW, byH, CELL_MAX)
  cellSize.value = Math.max(CELL_MIN, size > 0 ? size : CELL_MIN)
}

/* ---------------- 存档 ---------------- */

function persistSession() {
  const e = engine.value
  if (e.phase === PHASE.READY) return
  saveSession(e.serialize())
}

function restoreSession() {
  const data = loadSession()
  if (!data) return false
  const e = GameEngine.deserialize(data)
  if (!e) return false
  // 盘面几何必须与当前存档一致，否则丢弃（避免恢复出错位盘面）。
  // 这里只比尺寸与雷数，不强制 level 字符串相等：
  // 自定义难度与固定档位可能恰好同参数，此时恢复是安全的。
  const cfg = resolveLevel(settings)
  if (!cfg || cfg.cols !== e.cols || cfg.rows !== e.rows || cfg.mines !== e.mines) {
    clearSession()
    return false
  }
  engine.value = e
  elapsed.value = e.getElapsed()
  cursor.value = Math.floor((e.cols * e.rows) / 2)
  // 恢复后处于暂停态，首次点击继续（AC-15）
  if (e.phase === PHASE.PLAYING) e.paused = true
  bump()
  measureCell()
  return true
}

/* ---------------- 键盘 ---------------- */

function moveCursor(dx, dy, step = 1) {
  const e = engine.value
  const { cols, rows } = e
  if (!cols || !rows) return
  let idx = cursor.value < 0 ? Math.floor((cols * rows) / 2) : cursor.value
  let col = idx % cols
  let row = (idx - col) / cols
  col = Math.min(cols - 1, Math.max(0, col + dx * step))
  row = Math.min(rows - 1, Math.max(0, row + dy * step))
  cursor.value = row * cols + col
}

function onKeydown(ev) {
  const key = ev.key
  const mod = ev.ctrlKey || ev.metaKey

  // 撤销
  if (mod && (key === 'z' || key === 'Z')) {
    ev.preventDefault()
    undo()
    return
  }

  // 新开一局
  if (key === 'F2') {
    ev.preventDefault()
    restart()
    return
  }
  if ((key === 'r' || key === 'R') && !mod && engine.value.isOver) {
    ev.preventDefault()
    restart()
    return
  }

  // 暂停
  if (key === 'p' || key === 'P' || key === 'Escape') {
    if (showSettings.value) {
      showSettings.value = false
      return
    }
    if (showConfirm.value) {
      cancelLevel()
      return
    }
    ev.preventDefault()
    if (engine.value.isOver) {
      settleCollapsed.value = !settleCollapsed.value
      return
    }
    togglePause()
    return
  }

  // 关闭结算（仅在结算态拦截方向键等）
  if (engine.value.isOver && key === 'Enter') {
    ev.preventDefault()
    restart()
    return
  }

  // 方向键
  const dirs = {
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0],
    ArrowUp: [0, -1],
    ArrowDown: [0, 1]
  }
  if (dirs[key]) {
    ev.preventDefault()
    const [dx, dy] = dirs[key]
    moveCursor(dx, dy, ev.shiftKey ? 5 : 1)
    return
  }

  if (cursor.value < 0) return

  // 翻开
  if (key === 'Enter' || key === ' ') {
    ev.preventDefault()
    const i = cursor.value
    const st = engine.value.board.state[i]
    if (st === CELL.REVEALED) onChord(i)
    else onReveal(i)
    return
  }

  // 插旗
  if (key === 'f' || key === 'F') {
    ev.preventDefault()
    onFlag(cursor.value)
    return
  }

  // chording
  if (key === 'd' || key === 'D') {
    ev.preventDefault()
    onChord(cursor.value)
    return
  }

  // 提示
  if (key === 'h' || key === 'H') {
    ev.preventDefault()
    requestHint()
    return
  }
}

/* ---------------- 生命周期 ---------------- */

/**
 * 失焦暂停
 *
 * 不能一收到 blur 就暂停：点击页面内的按钮（撤销/提示/难度切换）在某些环境下
 * 会先触发一次 blur 再立刻回焦，此时暂停是误判。
 * 因此延迟 120ms 后复查 document.hasFocus()，确认真实离开才暂停。
 */
function onBlur() {
  persistSession()
  if (blurTimer) clearTimeout(blurTimer)
  blurTimer = setTimeout(() => {
    blurTimer = null
    if (document.hasFocus && document.hasFocus()) return
    if (engine.value.phase === PHASE.PLAYING && !engine.value.paused) {
      engine.value.pause()
      bump()
    }
    persistSession()
  }, 120)
}

/** 标签页隐藏 / 关闭时也要落盘，否则计时会丢（对应 AC-15） */
function onVisibilityChange() {
  if (document.visibilityState === 'hidden') {
    if (engine.value.phase === PHASE.PLAYING && !engine.value.paused) {
      engine.value.pause()
      bump()
    }
    persistSession()
  }
}

function onBeforeUnload() {
  if (engine.value.phase === PHASE.PLAYING && !engine.value.paused) {
    engine.value.pause()
  }
  persistSession()
}

onMounted(() => {
  // 主题必须在首帧前应用，否则会闪一下默认配色
  syncTheme()
  offSystemTheme = onSystemThemeChange(() => {
    // 只有"跟随系统"时才响应系统切换
    if (settings.theme === 'auto') syncTheme()
  })

  const restored = restoreSession()
  if (!restored) {
    newGame()
    showHintTip.value = true
    tipTimer = setTimeout(() => {
      showHintTip.value = false
    }, 3500)
  }


  startTicker()

  window.addEventListener('keydown', onKeydown)
  window.addEventListener('blur', onBlur)
  window.addEventListener('beforeunload', onBeforeUnload)
  document.addEventListener('visibilitychange', onVisibilityChange)

  if (window.ResizeObserver && stageRef.value) {
    resizeObserver = new ResizeObserver(() => measureCell())
    resizeObserver.observe(stageRef.value)
  }

  // uTools 退出时保存
  if (window.utools && window.utools.onPluginOut) {
    window.utools.onPluginOut(() => {
      engine.value.pause()
      persistSession()
    })
  }
})

onBeforeUnmount(() => {
  stopTicker()
  window.removeEventListener('keydown', onKeydown)
  window.removeEventListener('blur', onBlur)
  window.removeEventListener('beforeunload', onBeforeUnload)
  document.removeEventListener('visibilitychange', onVisibilityChange)
  if (resizeObserver) resizeObserver.disconnect()
  if (toastTimer) clearTimeout(toastTimer)
  if (hintTimer) clearTimeout(hintTimer)
  if (tipTimer) clearTimeout(tipTimer)
  if (blurTimer) clearTimeout(blurTimer)
  if (offSystemTheme) offSystemTheme()
})

watch(
  () => settings.theme,
  () => syncTheme()
)

watch(
  () => settings.level,
  () => {
    measureCell()
  }
)
</script>

<template>
  <div class="app">
    <!-- 顶栏 -->
    <header class="topbar">
      <div class="brand">
        <svg class="logo" viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="4.4" fill="currentColor" />
          <g stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
            <path d="M12 3v2.2M12 18.8V21M3 12h2.2M18.8 12H21" />
            <path d="M5.6 5.6l1.6 1.6M16.8 16.8l1.6 1.6M18.4 5.6l-1.6 1.6M7.2 16.8l-1.6 1.6" />
          </g>
        </svg>
        <span class="brand-name">扫雷</span>
      </div>

      <nav class="levels" role="tablist" aria-label="难度">
        <button
          v-for="key in LEVEL_ORDER"
          :key="key"
          class="level-btn"
          :class="{ active: currentLevel === key }"
          role="tab"
          :aria-selected="currentLevel === key"
          @click="requestLevel(key)"
        >
          {{ LEVELS[key].name }}
        </button>
        <button
          class="level-btn"
          :class="{ active: currentLevel === 'custom' }"
          role="tab"
          :aria-selected="currentLevel === 'custom'"
          title="自定义难度：在设置中调整尺寸与雷数"
          @click="showSettings = true"
        >
          自定义
        </button>
      </nav>

      <div class="top-right">
        <span class="mode-chip" :class="{ on: settings.noGuess }" :title="settings.noGuess ? '无猜模式：本盘可纯逻辑通关' : '标准模式：随机布雷，可能出现必猜'">
          {{ settings.noGuess ? '无猜' : '标准' }}
        </span>
        <button class="icon-btn" :title="themeToggleTitle" @click="toggleTheme">
          <!-- 深色时显示太阳（点击切浅色），浅色时显示月亮（点击切深色） -->
          <svg v-if="themeToggleIcon === 'sun'" viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="4.4" fill="none" stroke="currentColor" stroke-width="1.8" />
            <g stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
              <path d="M12 2.6v2.2M12 19.2v2.2M2.6 12h2.2M19.2 12h2.2" />
              <path d="M5.4 5.4l1.6 1.6M17 17l1.6 1.6M18.6 5.4L17 7M7 17l-1.6 1.6" />
            </g>
          </svg>
          <!--
            月亮：外弧 r=9、内弧 r=7，全部落点都在 24×24 的 viewBox 内。
            之前自写的路径超出 viewBox，被 SVG 默认裁剪，图标显示不全。
          -->
          <svg v-else viewBox="0 0 24 24" aria-hidden="true">
            <path
              d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        </button>
        <button class="icon-btn" title="设置" @click="showSettings = !showSettings">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="3.2" fill="none" stroke="currentColor" stroke-width="1.8" />
            <path
              d="M19.4 15a1.7 1.7 0 00.34 1.87l.06.06a2 2 0 11-2.83 2.83l-.06-.06a1.7 1.7 0 00-1.87-.34 1.7 1.7 0 00-1 1.55V21a2 2 0 11-4 0v-.09a1.7 1.7 0 00-1.1-1.55 1.7 1.7 0 00-1.87.34l-.06.06a2 2 0 11-2.83-2.83l.06-.06a1.7 1.7 0 00.34-1.87 1.7 1.7 0 00-1.55-1H3a2 2 0 110-4h.09A1.7 1.7 0 004.64 9a1.7 1.7 0 00-.34-1.87l-.06-.06a2 2 0 112.83-2.83l.06.06A1.7 1.7 0 009 4.64a1.7 1.7 0 001-1.55V3a2 2 0 114 0v.09a1.7 1.7 0 001 1.55 1.7 1.7 0 001.87-.34l.06-.06a2 2 0 112.83 2.83l-.06.06a1.7 1.7 0 00-.34 1.87V9a1.7 1.7 0 001.55 1H21a2 2 0 110 4h-.09a1.7 1.7 0 00-1.51 1z"
              fill="none"
              stroke="currentColor"
              stroke-width="1.4"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        </button>
      </div>
    </header>

    <!-- 状态条 -->
    <StatusBar
      :remaining="remainingMines"
      :elapsed="elapsed"
      :phase="phaseNow"
      :paused="isPaused"
      @restart="restart"
    />

    <!-- 盘面舞台 -->
    <main ref="stageRef" class="stage">
      <GameBoard
        v-if="engine.board"
        :board="engine.board"
        :render-version="version"
        :cell-size="cellSize"
        :detonated="detonated"
        :boom-cause="boomCause"
        :wrong-flags="wrongFlags"
        :lost="isLost"
        :cursor="cursor"
        :frozen="isFrozen"
        :hint-index="hint.index"
        :hint-kind="hint.kind"
        @reveal="onReveal"
        @flag="onFlag"
        @chord="onChord"
        @hover="cursor = $event"
      />

      <!-- 暂停遮罩 -->
      <div v-if="isPaused && !showSettle" class="pause-mask" @click="togglePause">
        <div class="pause-card">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <rect x="7" y="5" width="3.6" height="14" rx="1.4" fill="currentColor" />
            <rect x="13.4" y="5" width="3.6" height="14" rx="1.4" fill="currentColor" />
          </svg>
          <p class="pause-title">已暂停</p>
          <p class="pause-hint">点击任意处继续 · P 键切换</p>
        </div>
      </div>

      <!-- 首次进入提示 -->
      <transition name="fade">
        <div v-if="showHintTip" class="hint-bar">
          左键翻开 · 右键插旗 · 双击数字快速展开 · Ctrl+Z 撤销一步
        </div>
      </transition>

    </main>

    <!-- 结算面板：挂在 app 层，覆盖盘面与底栏，避免被 stage 高度裁切 -->
    <SettlePanel
      v-if="showSettle"
      :stats="statsNow"
      :records="records"
      :collapsed="settleCollapsed"
      @restart="restart"
      @toggle="settleCollapsed = !settleCollapsed"
      @close="settleCollapsed = true"
    />

    <!-- 底栏 -->
    <footer class="statusbar">
      <span class="stat">3BV <b>{{ threeBV || '--' }}</b></span>
      <span class="sep"></span>
      <span class="stat">3BV/s <b>{{ statsNow.bvPerSec > 0 ? statsNow.bvPerSec.toFixed(2) : '--' }}</b></span>
      <span class="sep"></span>
      <span class="stat">点击 <b>{{ statsNow.clicks }}</b></span>
      <span class="spacer"></span>
      <button class="link-btn" :disabled="!undoState.allowed || isFrozen" title="撤销上一步（Ctrl+Z）" @click="undo">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M9 7H5V3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
          <path d="M5.5 7.5A8 8 0 1112 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
        </svg>
        撤销{{ undoState.used >= 1 ? '（已用）' : '' }}
      </button>
      <button
        class="link-btn"
        :disabled="isFrozen"
        title="提示一个可推理的格子（H），使用后本局不计最佳成绩"
        @click="requestHint"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M9.2 17.4h5.6M10 20h4M12 3a6 6 0 00-3.6 10.8c.5.4.8 1 .8 1.6v.6h5.6v-.6c0-.6.3-1.2.8-1.6A6 6 0 0012 3z"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
        提示
      </button>
    </footer>


    <!--
      设置抽屉
      注意：<transition> 只允许一个根子元素，遮罩层必须放在 transition 之外，
      否则 Vue 编译期报错导致整页白屏。
    -->
    <div v-if="showSettings" class="drawer-mask" @click="showSettings = false"></div>
    <transition name="slide-right">
      <aside v-if="showSettings" class="drawer">
        <SettingsPanel
          :settings="settings"
          :stats="stats"
          @update="updateSetting"
          @reset-stats="resetStats"
          @apply-custom="applyCustom"
          @close="showSettings = false"
        />
      </aside>
    </transition>

    <!-- 难度切换确认 -->
    <div v-if="showConfirm" class="confirm-mask" @click.self="cancelLevel">
      <div class="confirm-card">
        <p class="confirm-title">当前对局将结束</p>
        <p class="confirm-desc">切换难度会丢弃本局进度，不会记为失败。</p>
        <div class="confirm-actions">
          <button class="ghost" @click="cancelLevel">继续本局</button>
          <button class="primary" @click="applyLevel(pendingLevel)">切换</button>
        </div>
      </div>
    </div>

    <!-- toast -->
    <transition name="fade">
      <div v-if="toast" class="toast">{{ toast }}</div>
    </transition>
  </div>
</template>

<style scoped>
.app {
  position: relative;
  display: flex;
  flex-direction: column;
  height: 100%;
  padding: 8px 16px 10px;
  box-sizing: border-box;
  overflow: hidden;
}

/* ---------- 顶栏 ---------- */
.topbar {
  display: flex;
  align-items: center;
  gap: 12px;
  height: 44px;
  flex: 0 0 auto;
}

.brand {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--text);
}

.logo {
  width: 18px;
  height: 18px;
  color: var(--accent);
}

.brand-name {
  font-size: 14px;
  font-weight: 700;
  letter-spacing: 0.02em;
}

.levels {
  display: flex;
  gap: 2px;
  padding: 2px;
  background: var(--panel-2);
  border: 1px solid var(--border);
  border-radius: 8px;
}

.level-btn {
  padding: 4px 12px;
  font-size: 12.5px;
  font-weight: 500;
  border: none;
  background: transparent;
  color: var(--text-dim);
  border-radius: 6px;
  cursor: pointer;
  transition: background-color 120ms ease, color 120ms ease;
}

.level-btn:hover {
  color: var(--text);
}

.level-btn.active {
  background: var(--panel);
  color: var(--text);
  font-weight: 600;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.1);
}

.top-right {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 8px;
}

.mode-chip {
  font-size: 11px;
  font-weight: 600;
  padding: 3px 8px;
  border-radius: 999px;
  border: 1px solid var(--border);
  color: var(--text-dim);
  cursor: default;
}

.mode-chip.on {
  color: var(--accent);
  border-color: var(--accent);
  background: var(--accent-soft);
}

.icon-btn {
  width: 30px;
  height: 30px;
  padding: 0;
  border: none;
  background: transparent;
  border-radius: 7px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-dim);
  transition: background-color 120ms ease, color 120ms ease;
}

.icon-btn:hover {
  background: var(--panel-2);
  color: var(--text);
}

.icon-btn svg {
  width: 18px;
  height: 18px;
}

/* ---------- 盘面舞台 ---------- */
.stage {
  position: relative;
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  align-items: center;
  justify-content: center;
}

.placeholder {
  color: var(--text-dim);
  font-size: 13px;
}

.pause-mask {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.42);
  backdrop-filter: blur(2px);
  border-radius: 8px;
  cursor: pointer;
  z-index: 15;
}

.pause-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  color: #fff;
}

.pause-card svg {
  width: 30px;
  height: 30px;
  opacity: 0.9;
}

.pause-title {
  margin: 0;
  font-size: 14px;
  font-weight: 700;
}

.pause-hint {
  margin: 0;
  font-size: 11.5px;
  opacity: 0.75;
}

.hint-bar {
  position: absolute;
  bottom: 12px;
  left: 50%;
  transform: translateX(-50%);
  padding: 7px 14px;
  font-size: 12px;
  color: var(--text-dim);
  background: var(--panel);
  border: 1px solid var(--border);
  border-radius: 999px;
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.1);
  white-space: nowrap;
  pointer-events: none;
  z-index: 12;
}

/* ---------- 底栏 ---------- */
.statusbar {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 36px;
  flex: 0 0 auto;
  font-size: 12px;
  color: var(--text-dim);
}

.stat b {
  color: var(--text);
  font-variant-numeric: tabular-nums;
  font-weight: 700;
}

.sep {
  width: 1px;
  height: 12px;
  background: var(--border);
}

.spacer {
  flex: 1 1 auto;
}

.link-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 10px;
  font-size: 12px;
  border: 1px solid var(--border);
  background: transparent;
  color: var(--text-dim);
  border-radius: 6px;
  cursor: pointer;
  transition: background-color 120ms ease, color 120ms ease, opacity 120ms ease;
}

.link-btn svg {
  width: 14px;
  height: 14px;
}

.link-btn:hover:not(:disabled) {
  background: var(--panel-2);
  color: var(--text);
}

.link-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

/* ---------- 设置抽屉 ---------- */
.drawer-mask {
  position: absolute;
  inset: 0;
  background: rgba(0, 0, 0, 0.28);
  z-index: 29;
  cursor: pointer;
}

.drawer {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  width: min(360px, 86%);
  background: var(--panel);
  border-left: 1px solid var(--border);
  box-shadow: -8px 0 24px rgba(0, 0, 0, 0.14);
  z-index: 30;
  overflow: hidden;
}

/* ---------- 确认弹层 ---------- */
.confirm-mask {
  position: absolute;
  inset: 0;
  background: rgba(0, 0, 0, 0.32);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 40;
}

.confirm-card {
  width: 300px;
  padding: 18px;
  background: var(--panel);
  border: 1px solid var(--border);
  border-radius: 12px;
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.24);
}

.confirm-title {
  margin: 0 0 6px;
  font-size: 14px;
  font-weight: 700;
}

.confirm-desc {
  margin: 0;
  font-size: 12px;
  line-height: 1.6;
  color: var(--text-dim);
}

.confirm-actions {
  display: flex;
  gap: 8px;
  margin-top: 16px;
}

.primary,
.ghost {
  flex: 1;
  height: 34px;
  border-radius: 8px;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  border: 1px solid transparent;
}

.primary {
  background: var(--accent);
  color: #fff;
}

.primary:hover {
  filter: brightness(1.08);
}

.ghost {
  background: transparent;
  color: var(--text-dim);
  border-color: var(--border);
}

.ghost:hover {
  background: var(--panel-2);
}

/* ---------- toast ---------- */
.toast {
  position: absolute;
  /* 抬到底栏之上，避免与 3BV/点击 等文字重叠 */
  bottom: 52px;
  left: 50%;
  transform: translateX(-50%);
  padding: 9px 16px;
  font-size: 12px;
  color: var(--text);
  background: var(--panel);
  border: 1px solid var(--border);
  border-radius: 8px;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.16);
  z-index: 50;
  white-space: nowrap;
  max-width: 90%;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* ---------- 过渡 ---------- */
.fade-enter-active,
.fade-leave-active {
  transition: opacity 180ms ease;
}
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

.slide-right-enter-active,
.slide-right-leave-active {
  transition: transform 200ms ease;
}
.slide-right-enter-from,
.slide-right-leave-to {
  transform: translateX(100%);
}
</style>