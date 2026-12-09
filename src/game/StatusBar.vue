<script setup>
/**
 * 状态条：剩余雷数 / 重开 / 计时
 * 表情随状态变化（文档 10.2）
 */
import { computed } from 'vue'
import { formatCount, formatTimer, formatSeconds } from '../game/format'
import { PHASE } from '../game/constants'

const props = defineProps({
  remaining: { type: Number, required: true },
  elapsed: { type: Number, required: true },
  phase: { type: String, required: true },
  paused: { type: Boolean, default: false }
})

const emit = defineEmits(['restart'])

const face = computed(() => {
  if (props.paused) return 'pause'
  if (props.phase === PHASE.WON) return 'win'
  if (props.phase === PHASE.LOST) return 'lost'
  return 'idle'
})

const faceLabel = computed(
  () =>
    ({ idle: '重新开始', win: '已通关，重新开始', lost: '已失败，重新开始', pause: '已暂停' }[
      face.value
    ])
)

const negative = computed(() => props.remaining < 0)
const timeTip = computed(() => `用时 ${formatSeconds(props.elapsed)} 秒`)
</script>

<template>
  <div class="status">
    <div class="counter" :class="{ negative }" :title="`剩余雷数 ${remaining}`">
      <svg class="mini" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="4.6" fill="currentColor" />
        <g stroke="currentColor" stroke-width="2" stroke-linecap="round">
          <path d="M12 3.6v2M12 18.4v2M3.6 12h2M18.4 12h2" />
        </g>
      </svg>
      <span>{{ formatCount(remaining) }}</span>
    </div>

    <button class="face" :aria-label="faceLabel" :title="faceLabel" @click="emit('restart')">
      <svg v-if="face === 'idle'" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="9" fill="#ffcf3f" stroke="#c99a10" stroke-width="1.4" />
        <circle cx="9" cy="10" r="1.3" fill="#3a2d00" />
        <circle cx="15" cy="10" r="1.3" fill="#3a2d00" />
        <path
          d="M8.4 14.4c1 1.5 2.3 2.2 3.6 2.2s2.6-.7 3.6-2.2"
          stroke="#3a2d00"
          stroke-width="1.4"
          fill="none"
          stroke-linecap="round"
        />
      </svg>
      <svg v-else-if="face === 'win'" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="9" fill="#ffcf3f" stroke="#c99a10" stroke-width="1.4" />
        <path
          d="M7.6 8.6l2.6 2.6M10.2 8.6l-2.6 2.6M13.8 8.6l2.6 2.6M16.4 8.6l-2.6 2.6"
          stroke="#3a2d00"
          stroke-width="1.4"
          stroke-linecap="round"
        />
        <path
          d="M7.6 14c1.2 2 2.7 3 4.4 3s3.2-1 4.4-3"
          stroke="#3a2d00"
          stroke-width="1.6"
          fill="none"
          stroke-linecap="round"
        />
      </svg>
      <svg v-else-if="face === 'lost'" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="9" fill="#ffcf3f" stroke="#c99a10" stroke-width="1.4" />
        <path
          d="M7.8 8.8l2.4 2.4M10.2 8.8l-2.4 2.4M13.8 8.8l2.4 2.4M16.2 8.8l-2.4 2.4"
          stroke="#3a2d00"
          stroke-width="1.4"
          stroke-linecap="round"
        />
        <path
          d="M8 16.4c1.2-1.4 2.5-2.1 4-2.1s2.8.7 4 2.1"
          stroke="#3a2d00"
          stroke-width="1.6"
          fill="none"
          stroke-linecap="round"
        />
      </svg>
      <svg v-else viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="9" fill="#ffcf3f" stroke="#c99a10" stroke-width="1.4" />
        <rect x="8" y="9.4" width="2.4" height="3.4" rx="1.2" fill="#3a2d00" />
        <rect x="13.6" y="9.4" width="2.4" height="3.4" rx="1.2" fill="#3a2d00" />
        <path d="M9 16.2h6" stroke="#3a2d00" stroke-width="1.6" stroke-linecap="round" />
      </svg>
    </button>

    <div class="counter" :title="timeTip">
      <svg class="mini" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="13" r="7.2" fill="none" stroke="currentColor" stroke-width="2" />
        <path
          d="M12 13V9.4M12 5.6V4M9.4 3.4h5.2"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
        />
      </svg>
      <span>{{ formatTimer(elapsed) }}</span>
    </div>
  </div>
</template>

<style scoped>
.status {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  height: 48px;
  flex: 0 0 auto;
  padding: 0 4px;
}

.counter {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 84px;
  padding: 6px 10px;
  background: var(--panel-2);
  border: 1px solid var(--border);
  border-radius: 6px;
  font-variant-numeric: tabular-nums;
  font-weight: 700;
  font-size: 18px;
  letter-spacing: 0.02em;
  color: var(--text);
}

.counter.negative {
  color: var(--danger);
  border-color: var(--danger);
  background: var(--danger-soft);
}

.counter .mini {
  width: 16px;
  height: 16px;
  opacity: 0.7;
  flex: 0 0 auto;
}

.face {
  width: 40px;
  height: 40px;
  padding: 0;
  border: none;
  background: transparent;
  cursor: pointer;
  border-radius: 8px;
  transition: transform 80ms ease, background-color 120ms ease;
  display: flex;
  align-items: center;
  justify-content: center;
}

.face svg {
  width: 32px;
  height: 32px;
}

.face:hover {
  background: var(--accent-soft);
}

.face:active {
  transform: scale(0.92);
}
</style>