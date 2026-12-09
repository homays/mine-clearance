/**
 * 可复现的伪随机数生成器（mulberry32）
 * 用整数种子，便于每日挑战/复盘时复现同一盘面
 */

export function createRng(seed) {
  let a = seed >>> 0
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** 生成一个随机整数种子 */
export function randomSeed() {
  return (Math.floor(Math.random() * 0xffffffff) ^ Date.now()) >>> 0
}

/**
 * Fisher-Yates 洗牌，取前 count 个，保证无重复
 * @param {number} total 候选池大小
 * @param {number} count 需要抽取的数量
 * @param {() => number} rng
 * @param {(i:number)=>boolean} [exclude] 命中时该下标不参与抽取
 */
export function pickIndices(total, count, rng, exclude) {
  const pool = []
  for (let i = 0; i < total; i++) {
    if (exclude && exclude(i)) continue
    pool.push(i)
  }
  if (pool.length < count) return null
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    const tmp = pool[i]
    pool[i] = pool[j]
    pool[j] = tmp
  }
  return pool.slice(0, count)
}