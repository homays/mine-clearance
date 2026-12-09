/**
 * 主题切换（深色 / 浅色 / 跟随系统）
 *
 * 设计取舍：
 *  - CSS 只维护两套变量（:root 浅色、:root[data-theme='dark'] 深色），
 *    不在 CSS 里再用 @media 复制一遍深色变量，避免两处维护跑偏。
 *  - "跟随系统"交给 JS 解析成具体值后写入 data-theme，
 *    这样 JS 侧随时知道"当前实际是亮还是暗"，图标与原生控件配色都能对上。
 */

/** 可选值 */
export const THEME_OPTIONS = [
  { key: 'auto', name: '跟随系统' },
  { key: 'light', name: '浅色' },
  { key: 'dark', name: '深色' }
]

const DARK_QUERY = '(prefers-color-scheme: dark)'

/** 系统当前是否偏好深色 */
export function systemPrefersDark() {
  if (typeof window === 'undefined' || !window.matchMedia) return false
  return window.matchMedia(DARK_QUERY).matches
}

/** 把设置项（auto/light/dark）解析成实际的 light/dark */
export function resolveTheme(pref) {
  if (pref === 'light' || pref === 'dark') return pref
  return systemPrefersDark() ? 'dark' : 'light'
}

/** 应用主题到 <html data-theme="...">，同时同步原生控件配色 */
export function applyTheme(pref) {
  if (typeof document === 'undefined') return resolveTheme(pref)
  const actual = resolveTheme(pref)
  document.documentElement.dataset.theme = actual
  // color-scheme 让滚动条、输入框等原生控件跟随主题
  document.documentElement.style.colorScheme = actual
  return actual
}

/**
 * 监听系统主题变化
 * @param {(isDark:boolean)=>void} handler
 * @returns {()=>void} 取消监听
 */
export function onSystemThemeChange(handler) {
  if (typeof window === 'undefined' || !window.matchMedia) return () => {}
  const mq = window.matchMedia(DARK_QUERY)
  const listener = (e) => handler(e.matches)
  if (mq.addEventListener) {
    mq.addEventListener('change', listener)
    return () => mq.removeEventListener('change', listener)
  }
  // 老内核回退
  mq.addListener(listener)
  return () => mq.removeListener(listener)
}