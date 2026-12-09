import { createApp } from 'vue'
import './main.css'
import App from './App.vue'
import { loadSettings } from './game/storage'
import { applyTheme } from './game/theme'

/**
 * 首帧前应用主题
 *
 * 如果等组件挂载后再设置，浏览器已经用默认（浅色）配色画过一帧，
 * 深色用户会看到一次白闪。这里挂载前同步读取设置并写入 data-theme。
 * 读取失败（如存储不可用）时退回 auto，不影响启动。
 */
try {
  applyTheme(loadSettings().theme)
} catch {
  applyTheme('auto')
}

createApp(App).mount('#app')