<script setup>
/**
 * 设置面板
 *
 * 分组：玩法（无猜 / 问号 / 禁旗 / 音效）、自定义难度、成绩
 * 自定义难度参数改动即时校验，非法时禁用"应用"按钮（E-07 / AC-18）
 */
import { computed, reactive, watch } from 'vue'
import {
  LEVELS,
  LEVEL_ORDER,
  MAX_REGEN,
  CUSTOM_LIMIT,
  CUSTOM_DEFAULT,
  maxMinesFor
} from '../game/constants'
import { formatSeconds, formatRatio, formatPercent, winRate } from '../game/format'
import { THEME_OPTIONS } from '../game/theme'

const props = defineProps({
  settings: { type: Object, required: true },
  stats: { type: Object, required: true }
})

const emit = defineEmits(['update', 'reset-stats', 'close', 'apply-custom'])

/** 自定义表单的本地编辑态，与 settings.custom 分离，避免边输边生效 */
const draft = reactive({ ...(props.settings.custom || CUSTOM_DEFAULT) })

watch(
  () => props.settings.custom,
  (c) => {
    if (c) Object.assign(draft, c)
  },
  { deep: true }
)

const minesUpper = computed(() => maxMinesFor(draft.cols, draft.rows))

/** 表单校验：返回错误文案，空字符串表示合法 */
const customError = computed(() => {
  if (!Number.isInteger(draft.cols) || draft.cols < CUSTOM_LIMIT.cols.min || draft.cols > CUSTOM_LIMIT.cols.max) {
    return `列数需在 ${CUSTOM_LIMIT.cols.min}~${CUSTOM_LIMIT.cols.max} 之间`
  }
  if (!Number.isInteger(draft.rows) || draft.rows < CUSTOM_LIMIT.rows.min || draft.rows > CUSTOM_LIMIT.rows.max) {
    return `行数需在 ${CUSTOM_LIMIT.rows.min}~${CUSTOM_LIMIT.rows.max} 之间`
  }
  if (!Number.isInteger(draft.mines) || draft.mines < CUSTOM_LIMIT.minesMin) {
    return `雷数至少 ${CUSTOM_LIMIT.minesMin}`
  }
  if (draft.mines > minesUpper.value) {
    return `该尺寸下雷数最多 ${minesUpper.value}（需保证首点周围安全）`
  }
  const density = draft.mines / (draft.cols * draft.rows)
  if (density > 0.35) return '雷密度过高（>35%），几乎无法推理，建议降低'
  return ''
})

/** 密度警告不阻断，仅提示 */
const densityWarn = computed(() => {
  const d = draft.mines / (draft.cols * draft.rows)
  return d > 0.25 && d <= 0.35 ? `密度 ${(d * 100).toFixed(1)}%，偏高` : ''
})

const levelRows = computed(() => {
  const rows = []
  for (const key of LEVEL_ORDER) {
    rows.push(buildRow(key, LEVELS[key].name, `${LEVELS[key].cols}×${LEVELS[key].rows} / ${LEVELS[key].mines} 雷`, key))
    // NF 成绩与标准分表并列展示，便于对比
    const nf = props.stats[`nf:${key}`]
    if (nf && nf.wins + nf.losses > 0) {
      rows.push({
        ...buildRow(`nf:${key}`, `${LEVELS[key].name} · NF`, '禁旗', `nf:${key}`),
        key: `nf:${key}`
      })
    }
  }
  const custom = props.stats.custom
  if (custom && custom.wins + custom.losses > 0) {
    rows.push(buildRow('custom', '自定义', '不记最佳成绩', 'custom', true))
  }
  return rows
})

function buildRow(key, name, desc, statKey, noBest = false) {
  const s = props.stats[statKey] || {}
  return {
    key,
    name,
    desc,
    // 自定义盘面不可比，不显示最佳时间
    best: noBest ? '—' : s.bestTime ? formatSeconds(s.bestTime * 1000) + 's' : '--',
    bvps: noBest ? '—' : s.bestBvPerSec ? formatRatio(s.bestBvPerSec) : '--',
    rate: s.wins + s.losses > 0 ? formatPercent(winRate(s)) : '--',
    rounds: `${s.wins || 0}/${(s.wins || 0) + (s.losses || 0)}`,
    streak: s.maxStreak || 0
  }
}

/** 数字输入统一转成整数，空值回退到 0 以便校验提示 */
function onNum(field, e) {
  const v = e.target.value
  const n = v === '' ? 0 : Math.floor(Number(v))
  draft[field] = Number.isFinite(n) ? n : 0
}

function applyCustom() {
  if (customError.value) return
  emit('apply-custom', { ...draft })
}

function usePreset() {
  Object.assign(draft, CUSTOM_DEFAULT)
}
</script>

<template>
  <div class="settings">
    <div class="head">
      <h3>设置</h3>
      <button class="icon-btn" title="关闭（Esc）" @click="emit('close')">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
        </svg>
      </button>
    </div>

    <div class="group">
      <div class="group-title">外观</div>
      <div class="row theme-row">
        <div class="row-text">
          <span class="row-title">主题</span>
          <span class="row-desc">深色模式夜间更护眼；跟随系统会随操作系统的深浅色自动切换。</span>
        </div>
      </div>
      <div class="segmented" role="radiogroup" aria-label="主题">
        <button
          v-for="opt in THEME_OPTIONS"
          :key="opt.key"
          class="seg-btn"
          :class="{ active: settings.theme === opt.key }"
          role="radio"
          :aria-checked="settings.theme === opt.key"
          @click="emit('update', { theme: opt.key })"
        >
          {{ opt.name }}
        </button>
      </div>
    </div>

    <div class="group">
      <div class="group-title">玩法</div>

      <label class="row">
        <div class="row-text">
          <span class="row-title">无猜模式</span>
          <span class="row-desc">
            每盘保证可纯逻辑通关，不出现必猜。生成时最多尝试 {{ MAX_REGEN }} 次。
          </span>
        </div>
        <button
          class="switch"
          :class="{ on: settings.noGuess }"
          role="switch"
          :aria-checked="settings.noGuess"
          @click="emit('update', { noGuess: !settings.noGuess })"
        >
          <span class="knob"></span>
        </button>
      </label>

      <label class="row">
        <div class="row-text">
          <span class="row-title">问号标记</span>
          <span class="row-desc">
            开启后右键三态循环：旗 → 问号 → 空白。问号不计数、可被翻开。
            <template v-if="settings.noFlag">（禁旗模式下不可用）</template>
          </span>
        </div>
        <button
          class="switch"
          :class="{ on: settings.useQuestion, disabled: settings.noFlag }"
          role="switch"
          :aria-checked="settings.useQuestion"
          :disabled="settings.noFlag"
          :title="settings.noFlag ? '禁旗模式下右键失效，问号不可用' : ''"
          @click="emit('update', { useQuestion: !settings.useQuestion })"
        >
          <span class="knob"></span>
        </button>
      </label>

      <label class="row">
        <div class="row-text">
          <span class="row-title">禁旗模式（NF）</span>
          <span class="row-desc">
            右键失效，只靠左键推进。成绩单独记录，与标准玩法分开比较。
            开启时会自动关闭问号标记。
          </span>
        </div>
        <button
          class="switch"
          :class="{ on: settings.noFlag }"
          role="switch"
          :aria-checked="settings.noFlag"
          @click="emit('update', { noFlag: !settings.noFlag })"
        >
          <span class="knob"></span>
        </button>
      </label>

      <label class="row">
        <div class="row-text">
          <span class="row-title">音效</span>
          <span class="row-desc">默认关闭，仅翻格与结算有轻提示音。</span>
        </div>
        <button
          class="switch"
          :class="{ on: settings.sound }"
          role="switch"
          :aria-checked="settings.sound"
          @click="emit('update', { sound: !settings.sound })"
        >
          <span class="knob"></span>
        </button>
      </label>

      <p class="note">玩法开关在下一局生效，不会中断当前对局。</p>
    </div>

    <div class="group">
      <div class="group-title">自定义难度</div>
      <div class="custom-form">
        <label class="field">
          <span class="field-label">列</span>
          <input
            class="field-input"
            type="number"
            :min="CUSTOM_LIMIT.cols.min"
            :max="CUSTOM_LIMIT.cols.max"
            :value="draft.cols"
            @input="onNum('cols', $event)"
          />
          <span class="field-range">{{ CUSTOM_LIMIT.cols.min }}~{{ CUSTOM_LIMIT.cols.max }}</span>
        </label>

        <label class="field">
          <span class="field-label">行</span>
          <input
            class="field-input"
            type="number"
            :min="CUSTOM_LIMIT.rows.min"
            :max="CUSTOM_LIMIT.rows.max"
            :value="draft.rows"
            @input="onNum('rows', $event)"
          />
          <span class="field-range">{{ CUSTOM_LIMIT.rows.min }}~{{ CUSTOM_LIMIT.rows.max }}</span>
        </label>

        <label class="field">
          <span class="field-label">雷</span>
          <input
            class="field-input"
            type="number"
            :min="CUSTOM_LIMIT.minesMin"
            :max="minesUpper"
            :value="draft.mines"
            @input="onNum('mines', $event)"
          />
          <span class="field-range">≤ {{ minesUpper }}</span>
        </label>
      </div>

      <p v-if="customError" class="form-error">{{ customError }}</p>
      <p v-else-if="densityWarn" class="form-warn">{{ densityWarn }}</p>
      <p v-else class="form-hint">
        {{ draft.cols }}×{{ draft.rows }} = {{ draft.cols * draft.rows }} 格，雷密度
        {{ ((draft.mines / (draft.cols * draft.rows)) * 100).toFixed(1) }}%
      </p>

      <div class="form-actions">
        <button class="ghost" @click="usePreset">恢复默认</button>
        <button class="primary" :disabled="!!customError" @click="applyCustom">以此开局</button>
      </div>
    </div>

    <div class="group">
      <div class="group-title">成绩（仅本地保存）</div>
      <div class="stat-list">
        <div v-for="r in levelRows" :key="r.key" class="stat-row">
          <div class="stat-lv">
            <span class="lv">{{ r.name }}</span>
            <span class="lv-desc">{{ r.desc }}</span>
          </div>
          <div class="stat-cells">
            <div class="cell-metric">
              <span class="cm-label">最佳</span>
              <span class="cm-value">{{ r.best }}</span>
            </div>
            <div class="cell-metric">
              <span class="cm-label">3BV/s</span>
              <span class="cm-value">{{ r.bvps }}</span>
            </div>
            <div class="cell-metric">
              <span class="cm-label">胜率</span>
              <span class="cm-value">{{ r.rate }}</span>
            </div>
            <div class="cell-metric">
              <span class="cm-label">胜/总</span>
              <span class="cm-value">{{ r.rounds }}</span>
            </div>
            <div class="cell-metric">
              <span class="cm-label">连胜</span>
              <span class="cm-value">{{ r.streak }}</span>
            </div>
          </div>
        </div>
      </div>
      <button class="danger-link" @click="emit('reset-stats')">清除全部成绩</button>
    </div>
  </div>
</template>

<style scoped>
.settings {
  padding: 14px 16px 18px;
  overflow-y: auto;
  height: 100%;
  box-sizing: border-box;
}

.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

h3 {
  margin: 0;
  font-size: 15px;
}

.icon-btn {
  width: 28px;
  height: 28px;
  padding: 0;
  border: none;
  background: transparent;
  border-radius: 6px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-dim);
}

.icon-btn:hover {
  background: var(--panel-2);
}

.icon-btn svg {
  width: 18px;
  height: 18px;
}

.group {
  margin-top: 16px;
}

.group-title {
  font-size: 12px;
  color: var(--text-dim);
  margin-bottom: 8px;
}

.row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding: 10px 0;
  border-bottom: 1px solid var(--border);
}

.row:last-of-type {
  border-bottom: none;
}

.row-text {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.row-title {
  font-size: 13px;
  font-weight: 600;
}

.row-desc {
  font-size: 11.5px;
  line-height: 1.5;
  color: var(--text-dim);
}

.note {
  margin: 6px 0 0;
  font-size: 11px;
  color: var(--text-dim);
}

.switch {
  flex: 0 0 auto;
  width: 42px;
  height: 24px;
  border-radius: 999px;
  border: 1px solid var(--border-strong);
  background: var(--panel-2);
  padding: 2px;
  cursor: pointer;
  transition: background-color 140ms ease, border-color 140ms ease;
  display: flex;
  align-items: center;
}

.switch.on {
  background: var(--accent);
  border-color: var(--accent);
}

.switch.disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.knob {
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.25);
  transition: transform 140ms ease;
}

.switch.on .knob {
  transform: translateX(18px);
}

/* ---------- 主题分段控件 ---------- */
.theme-row {
  border-bottom: none;
  padding-bottom: 4px;
}

.segmented {
  display: flex;
  gap: 2px;
  padding: 3px;
  background: var(--panel-2);
  border: 1px solid var(--border);
  border-radius: 8px;
}

.seg-btn {
  flex: 1;
  height: 28px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--text-dim);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 120ms ease, color 120ms ease;
}

.seg-btn:hover:not(.active) {
  color: var(--text);
}

.seg-btn.active {
  background: var(--panel);
  color: var(--text);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.12);
}

/* ---------- 自定义难度表单 ---------- */
.custom-form {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.field-label {
  font-size: 11px;
  color: var(--text-dim);
}

.field-input {
  width: 100%;
  box-sizing: border-box;
  height: 30px;
  padding: 0 8px;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  color: var(--text);
  background: var(--panel-2);
  border: 1px solid var(--border-strong);
  border-radius: 6px;
  outline: none;
}

.field-input:focus {
  border-color: var(--accent);
}

.field-range {
  font-size: 10px;
  color: var(--text-dim);
}

.form-hint,
.form-warn,
.form-error {
  margin: 8px 0 0;
  font-size: 11.5px;
  line-height: 1.5;
}

.form-hint {
  color: var(--text-dim);
}

.form-warn {
  color: var(--warn);
}

.form-error {
  color: var(--danger);
}

.form-actions {
  display: flex;
  gap: 8px;
  margin-top: 10px;
}

.primary,
.ghost {
  flex: 1;
  height: 32px;
  border-radius: 8px;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  border: 1px solid transparent;
  transition: filter 120ms ease, background-color 120ms ease;
}

.primary {
  background: var(--accent);
  color: #fff;
}

.primary:hover:not(:disabled) {
  filter: brightness(1.08);
}

.primary:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.ghost {
  background: transparent;
  color: var(--text-dim);
  border-color: var(--border);
}

.ghost:hover {
  background: var(--panel-2);
}

/* ---------- 成绩 ---------- */
.stat-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.stat-row {
  padding: 8px 10px;
  background: var(--panel-2);
  border: 1px solid var(--border);
  border-radius: 8px;
}

.stat-lv {
  display: flex;
  align-items: baseline;
  gap: 8px;
}

.lv {
  font-weight: 700;
  font-size: 12.5px;
}

.lv-desc {
  font-size: 10.5px;
  color: var(--text-dim);
}

.stat-cells {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 4px;
  margin-top: 6px;
}

.cell-metric {
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.cm-label {
  font-size: 10px;
  color: var(--text-dim);
}

.cm-value {
  font-size: 12px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.danger-link {
  margin-top: 12px;
  padding: 6px 0;
  border: none;
  background: transparent;
  color: var(--danger);
  font-size: 12px;
  cursor: pointer;
  text-decoration: underline;
  text-underline-offset: 3px;
}

.danger-link:hover {
  opacity: 0.8;
}
</style>