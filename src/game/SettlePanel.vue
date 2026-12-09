<script setup>
/**
 * 结算面板：五项指标 + 破纪录提示（文档 11.2-D / 13.2）
 * 从底部滑入，不阻塞"再来一局"
 */
import { computed } from 'vue'
import { formatSeconds, formatRatio, formatPercent } from '../game/format'
import { PHASE } from '../game/constants'

const props = defineProps({
  stats: { type: Object, required: true },
  records: { type: Object, default: () => ({ bestTime: false, bestBvPerSec: false }) },
  collapsed: { type: Boolean, default: false }
})

const emit = defineEmits(['restart', 'toggle', 'close'])

const won = computed(() => props.stats.phase === PHASE.WON)

const title = computed(() => (won.value ? '通关' : '踩雷了'))

const subtitle = computed(() => {
  if (won.value && props.stats.assisted) return '使用了撤销，本局不计入最佳成绩'
  if (won.value && props.stats.hinted) return '使用了提示，本局不计入最佳成绩'
  if (won.value && props.stats.degraded) return '本局未能生成无猜盘面，已按标准随机布置'
  if (won.value && props.stats.custom) return '自定义盘面，仅记录完成局数，不参与最佳成绩比较'
  if (won.value && props.stats.noFlag) return '禁旗模式，成绩单独记录'
  if (!won.value) return '下次可以试着先确认边界，再推进内部'
  return ''
})

const rows = computed(() => [
  { key: 'time', label: '用时', value: formatSeconds(props.stats.seconds * 1000) + 's', hot: props.records.bestTime },
  { key: 'bv', label: '3BV', value: String(props.stats.threeBV) },
  { key: 'bvps', label: '3BV/s', value: formatRatio(props.stats.bvPerSec), hot: props.records.bestBvPerSec },
  { key: 'ioe', label: '点击效率', value: formatRatio(props.stats.ioe) },
  { key: 'acc', label: '准确率', value: formatPercent(props.stats.accuracy) }
])

const hasRecord = computed(() => props.records.bestTime || props.records.bestBvPerSec)
</script>

<template>
  <div class="settle" :class="{ collapsed }">
    <div class="head">
      <div class="title-line">
        <span class="badge" :class="won ? 'win' : 'lose'">{{ title }}</span>
        <span v-if="hasRecord" class="record">新纪录</span>
      </div>
      <button class="icon-btn" :title="collapsed ? '展开结算' : '收起结算'" @click="emit('toggle')">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path
            :d="collapsed ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      </button>
    </div>

    <div v-show="!collapsed" class="body">
      <p v-if="subtitle" class="subtitle">{{ subtitle }}</p>

      <div class="metrics">
        <div v-for="r in rows" :key="r.key" class="metric" :class="{ hot: r.hot }">
          <span class="m-label">{{ r.label }}</span>
          <span class="m-value">{{ r.value }}</span>
        </div>
      </div>

      <div class="actions">
        <button class="primary" @click="emit('restart')">再来一局</button>
        <button class="ghost" @click="emit('close')">查看盘面</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.settle {
  position: absolute;
  left: 16px;
  right: 16px;
  bottom: 8px;
  max-height: calc(100% - 16px);
  overflow-y: auto;
  background: var(--panel);
  border: 1px solid var(--border);
  border-radius: 12px;
  box-shadow: 0 -6px 24px rgba(0, 0, 0, 0.28);
  padding: 12px 14px 14px;
  box-sizing: border-box;
  animation: slide-up 200ms ease-out;
  z-index: 20;
}

.settle.collapsed {
  padding-bottom: 10px;
}

@keyframes slide-up {
  from {
    transform: translateY(100%);
    opacity: 0;
  }
  to {
    transform: translateY(0);
    opacity: 1;
  }
}

.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.title-line {
  display: flex;
  align-items: center;
  gap: 8px;
}

.badge {
  font-size: 15px;
  font-weight: 700;
  padding: 2px 10px;
  border-radius: 999px;
}

.badge.win {
  color: var(--success);
  background: rgba(47, 158, 95, 0.12);
}

.badge.lose {
  color: var(--danger);
  background: var(--danger-soft);
}

.record {
  font-size: 12px;
  font-weight: 700;
  color: #fff;
  background: var(--accent);
  padding: 2px 8px;
  border-radius: 999px;
  animation: pop 300ms ease-out;
}

@keyframes pop {
  from {
    transform: scale(0.7);
    opacity: 0;
  }
  to {
    transform: scale(1);
    opacity: 1;
  }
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

.subtitle {
  margin: 8px 0 0;
  font-size: 12px;
  line-height: 1.5;
  color: var(--text-dim);
}

.metrics {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 8px;
  margin-top: 10px;
}

.metric {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px 6px;
  background: var(--panel-2);
  border: 1px solid var(--border);
  border-radius: 8px;
  text-align: center;
}

.metric.hot {
  border-color: var(--accent);
  background: var(--accent-soft);
}

.m-label {
  font-size: 11px;
  color: var(--text-dim);
}

.m-value {
  font-size: 15px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.actions {
  display: flex;
  gap: 8px;
  margin-top: 12px;
}

.primary,
.ghost {
  flex: 1;
  height: 36px;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  border: 1px solid transparent;
  transition: filter 120ms ease, background-color 120ms ease;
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
</style>