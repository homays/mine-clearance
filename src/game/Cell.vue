<script setup>
/**
 * 单个格子
 *
 * 关键约束（文档 1.2 / 5.1 / 12.2）：
 *  - 区分 press 与 click：按下只做下沉反馈，松开才触发翻开，杜绝"按下即翻"误触
 *  - flagged 状态左键不翻开
 *  - 双击数字触发 chording（由父级处理判定）
 */
import { computed, ref } from 'vue'
import { CELL } from '../game/constants'

const props = defineProps({
  state: { type: Number, required: true },
  adjacent: { type: Number, required: true },
  size: { type: Number, required: true },
  detonated: { type: Boolean, default: false },
  boomCause: { type: Boolean, default: false },
  wrongFlag: { type: Boolean, default: false },
  lost: { type: Boolean, default: false },
  cursor: { type: Boolean, default: false },
  frozen: { type: Boolean, default: false },
  /** 提示类型：'' 无 / 'safe' 可翻开 / 'mine' 可插旗 */
  hint: { type: String, default: '' }
})

const emit = defineEmits(['reveal', 'flag', 'chord', 'hover'])

const pressing = ref(false)

const isRevealed = computed(() => props.state === CELL.REVEALED)
const isFlagged = computed(() => props.state === CELL.FLAGGED)
const isQuestion = computed(() => props.state === CELL.QUESTION)

/** 失败后揭示：未翻开且是雷 */
const showMine = computed(() => props.lost && !isRevealed.value && props.adjacent === -1)
const showWrongFlag = computed(() => props.lost && isFlagged.value && props.adjacent !== -1)

const numberText = computed(() => {
  if (!isRevealed.value) return ''
  if (props.adjacent <= 0) return ''
  return String(props.adjacent)
})

const ariaLabel = computed(() => {
  if (isFlagged.value) return '已插旗'
  if (isQuestion.value) return '问号标记'
  if (!isRevealed.value) return '未翻开'
  if (props.adjacent <= 0) return '空白'
  return String(props.adjacent)
})

function onPointerDown(e) {
  if (props.frozen) return
  // 已插旗格也允许按下反馈，但不触发翻开
  if (e.button === 0) pressing.value = true
}

function onPointerUp(e) {
  if (props.frozen) {
    pressing.value = false
    return
  }
  if (e.button === 0 && pressing.value) {
    pressing.value = false
    if (isRevealed.value) {
      emit('chord')
    } else if (!isFlagged.value) {
      emit('reveal')
    }
  }
}

function onPointerLeave() {
  pressing.value = false
}

function onContextMenu(e) {
  e.preventDefault()
  if (props.frozen) return
  if (isRevealed.value) return
  emit('flag')
}

/** 双击 = chording，阻止默认与后续单击 */
function onDblClick(e) {
  e.preventDefault()
  if (props.frozen) return
  if (!isRevealed.value) return
  emit('chord')
}

/** 中键 chording */
function onAuxClick(e) {
  if (e.button !== 1) return
  e.preventDefault()
  if (props.frozen) return
  if (!isRevealed.value) return
  emit('chord')
}
</script>

<template>
  <div
    class="cell"
    :class="{
      revealed: isRevealed,
      hidden: !isRevealed,
      pressing,
      flagged: isFlagged,
      question: isQuestion,
      'hint-safe': hint === 'safe',
      'hint-mine': hint === 'mine',
      cursor,
      detonated,
      'boom-cause': boomCause,
      'wrong-flag': showWrongFlag
    }"
    :style="{ width: size + 'px', height: size + 'px', fontSize: Math.round(size * 0.62) + 'px' }"
    :aria-label="ariaLabel"
    role="gridcell"
    @pointerdown="onPointerDown"
    @pointerup="onPointerUp"
    @pointerleave="onPointerLeave"
    @contextmenu="onContextMenu"
    @dblclick="onDblClick"
    @auxclick="onAuxClick"
    @mouseenter="emit('hover')"
  >
    <!-- 雷 -->
    <svg v-if="showMine" class="icon mine" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="5.2" fill="currentColor" />
      <g stroke="currentColor" stroke-width="2" stroke-linecap="round">
        <path d="M12 3.2v2.4M12 18.4v2.4M3.2 12h2.4M18.4 12h2.4" />
        <path d="M5.8 5.8l1.7 1.7M16.5 16.5l1.7 1.7M18.2 5.8l-1.7 1.7M7.5 16.5l-1.7 1.7" />
      </g>
    </svg>
    <!-- 旗 -->
    <svg v-else-if="isFlagged" class="icon flag" viewBox="0 0 24 24" aria-hidden="true">
      <!-- 旗面 -->
      <path d="M9 4.5h10l-4.2 4.1L19 12.7H9z" fill="currentColor" />
      <!-- 旗杆 -->
      <path d="M7 3v18" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
      <!-- 底座 -->
      <path d="M3.5 21h7" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
    </svg>
    <!-- 问号标记：类名用 qmark，不能叫 question——
         否则 .question 的 pointer-events:none 会命中格子根元素，
         导致整个问号格收不到任何鼠标事件（曾导致"鼠标移不进去、点不动"） -->
    <span v-else-if="isQuestion" class="qmark" aria-hidden="true">?</span>
    <!-- 数字 -->
    <span v-else-if="numberText" class="num" :class="'n' + numberText">{{ numberText }}</span>
    <!-- 错旗：旗 + 红叉 -->
    <span v-if="showWrongFlag" class="cross" aria-hidden="true"></span>
  </div>
</template>

<style scoped>
.cell {
  position: relative;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 2px;
  user-select: none;
  -webkit-user-select: none;
  cursor: pointer;
  transition: background-color 70ms linear, box-shadow 70ms linear;
  line-height: 1;
}

/* 未翻开：立体感（文档 10.4） */
.hidden {
  background: var(--cell-hidden);
  box-shadow: var(--shadow-raise);
}

.hidden:hover {
  background: var(--cell-hidden-hover);
}

/* 按下反馈（L1 微反馈） */
.pressing.hidden {
  background: var(--cell-hidden-press);
  box-shadow: inset 1px 1px 0 rgba(0, 0, 0, 0.12);
  transform: translateY(1px);
}

/* 已翻开：纯平底，与未翻开形成层级差 */
.revealed {
  background: var(--cell-revealed);
  box-shadow: var(--shadow-flat);
  cursor: default;
}

.revealed:hover {
  background: var(--cell-revealed);
}

.flagged {
  cursor: default;
}

.detonated {
  background: var(--danger) !important;
  color: #fff !important;
  animation: boom 200ms ease-in-out 2;
}

.boom-cause:not(.detonated) {
  background: var(--danger-soft) !important;
  color: var(--danger) !important;
}

.wrong-flag {
  background: var(--danger-soft) !important;
  color: var(--danger) !important;
}

@keyframes boom {
  0%,
  100% {
    filter: brightness(1);
  }
  50% {
    filter: brightness(1.45);
  }
}

.cursor {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
  z-index: 1;
}

/* 提示高亮：安全格绿色、雷格红色，用实心描边保证在任何底色上都醒目 */
.hint-safe::after,
.hint-mine::after {
  content: '';
  position: absolute;
  inset: -1px;
  border-radius: 3px;
  pointer-events: none;
  animation: hint-pulse 1000ms ease-in-out infinite;
  z-index: 3;
}

.hint-safe::after {
  border: 3px solid var(--success);
  box-shadow: 0 0 8px 2px rgba(47, 158, 95, 0.55);
  background: rgba(47, 158, 95, 0.3);
}

.hint-mine::after {
  border: 3px solid var(--danger);
  box-shadow: 0 0 8px 2px rgba(217, 58, 58, 0.55);
  background: rgba(217, 58, 58, 0.3);
}

/* 深色下提高提示底色的不透明度，保证在深色格子上看得清 */
:root[data-theme='dark'] .hint-safe::after {
  background: rgba(87, 201, 138, 0.4);
}

:root[data-theme='dark'] .hint-mine::after {
  background: rgba(239, 83, 80, 0.42);
}

@keyframes hint-pulse {
  0%,
  100% {
    opacity: 0.45;
  }
  50% {
    opacity: 1;
  }
}

.icon {
  /* 用固定宽高 + 不收缩，避免 flex 把 SVG 压扁 */
  width: 70%;
  height: 70%;
  min-width: 0;
  display: block;
  color: var(--text);
  pointer-events: none;
  flex: 0 0 auto;
}

.flagged .icon.flag {
  color: var(--danger);
}

/* 问号标记：与旗子明显区分，弱化的中性色 */
/* 问号字符样式。注意类名是 qmark，避免与格子状态类 .question 冲突 */
.qmark {
  font-weight: 700;
  font-size: 88%;
  line-height: 1;
  color: var(--warn);
  pointer-events: none;
  user-select: none;
  font-variant-numeric: tabular-nums;
}

.revealed .icon.mine {
  color: var(--text);
}

.num {
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.02em;
  pointer-events: none;
  line-height: 1;
  display: block;
}

.n1 { color: var(--n1); }
.n2 { color: var(--n2); }
.n3 { color: var(--n3); }
.n4 { color: var(--n4); }
.n5 { color: var(--n5); }
.n6 { color: var(--n6); }
.n7 { color: var(--n7); }
.n8 { color: var(--n8); }

/* 错旗红叉 */
.cross {
  position: absolute;
  inset: 14%;
  pointer-events: none;
}

.cross::before,
.cross::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  top: 50%;
  height: 2px;
  background: var(--danger);
  border-radius: 1px;
}

.cross::before {
  transform: rotate(45deg);
}

.cross::after {
  transform: rotate(-45deg);
}
</style>