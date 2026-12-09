<script setup>
/**
 * 插件根组件：仅承载扫雷主页面
 * 保留 onPluginEnter 钩子，便于后续扩展入口参数
 */
import { onMounted } from 'vue'
import Minesweeper from './game/Minesweeper.vue'

onMounted(() => {
  if (window.utools && window.utools.onPluginEnter) {
    window.utools.onPluginEnter(() => {
      // 进入插件无需额外处理：页面挂载时已恢复上次会话
    })
  }
})
</script>

<template>
  <Minesweeper />
</template>