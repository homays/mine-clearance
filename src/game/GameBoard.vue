<script setup>
/**
 * 盘面容器
 *
 * 重要：盘面用 Uint8Array 存状态，元素级修改不会触发 Vue 的响应式追踪。
 * 因此这里不使用 v-for 直接读 board.state[i]，而是在 renderVersion 变化时
 * 生成一份浅快照（items），由快照驱动渲染，保证每次操作都能正确刷新。
 */
import { computed } from 'vue'
import CellItem from './Cell.vue'

const props = defineProps({
  board: { type: Object, required: true },
  cellSize: { type: Number, required: true },
  /** 渲染版本号，父级每次操作后自增，作为快照重算依据 */
  renderVersion: { type: Number, default: 0 },
  detonated: { type: Number, default: null },
  boomCause: { type: Array, default: () => [] },
  wrongFlags: { type: Array, default: () => [] },
  lost: { type: Boolean, default: false },
  cursor: { type: Number, default: -1 },
  frozen: { type: Boolean, default: false },
  /** 提示高亮的格子索引 */
  hintIndex: { type: Number, default: -1 },
  /** 提示类型：safe 可翻开 / mine 可插旗 */
  hintKind: { type: String, default: '' }
})

const emit = defineEmits(['reveal', 'flag', 'chord', 'hover'])

/** 快照：依赖 renderVersion，确保状态变更后重算 */
const items = computed(() => {
  void props.renderVersion
  void props.board
  const total = props.board.cols * props.board.rows
  const adj = props.board.adjacent
  const st = props.board.state
  const out = new Array(total)
  for (let i = 0; i < total; i++) {
    out[i] = { state: st[i], adjacent: adj ? adj[i] : 0 }
  }
  return out
})

const boomSet = computed(() => new Set(props.boomCause))
const wrongSet = computed(() => new Set(props.wrongFlags))

const gridStyle = computed(() => ({
  gridTemplateColumns: `repeat(${props.board.cols}, ${props.cellSize}px)`,
  gridAutoRows: `${props.cellSize}px`
}))
</script>

<template>
  <div class="board-wrap">
    <div class="board" :style="gridStyle" role="grid">
      <CellItem
        v-for="(item, i) in items"
        :key="i"
        :state="item.state"
        :adjacent="item.adjacent"
        :size="cellSize"
        :detonated="detonated === i"
        :boom-cause="boomSet.has(i)"
        :wrong-flag="wrongSet.has(i)"
        :lost="lost"
        :cursor="cursor === i"
        :frozen="frozen"
        :hint="hintIndex === i ? hintKind : ''"
        @reveal="emit('reveal', i)"
        @flag="emit('flag', i)"
        @chord="emit('chord', i)"
        @hover="emit('hover', i)"
      />
    </div>
  </div>
</template>

<style scoped>
.board-wrap {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 8px;
  box-sizing: border-box;
  min-height: 0;
}

.board {
  display: grid;
  gap: 1px;
  padding: 2px;
  background: var(--border-strong);
  border-radius: 4px;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.12);
}
</style>