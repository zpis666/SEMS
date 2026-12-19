// 滚动位置的应用（动效规范第 9.3 节）。
// 浏览器会把超出文档高度的滚动位置截断到最大滚动量，所以"恢复到离开时的位置"必须等文档足够高再执行，
// 否则后退到列表页时内容还没加载出来，位置会被截成 0。

export function applyScroll(position) {
  const top = Math.max(0, position?.top ?? 0)
  const left = Math.max(0, position?.left ?? 0)
  window.scrollTo(left, top)
  // 没滚到位说明文档还不够高
  return Math.abs(window.scrollY - top) <= 1
}

// 等到能滚到位再滚；超时返回 false，由调用方回落到顶部
export function scrollWhenReady(position, timeout = 400) {
  if (applyScroll(position)) return Promise.resolve(true)
  return new Promise((resolve) => {
    const started = performance.now()
    const tick = () => {
      if (applyScroll(position)) {
        resolve(true)
      } else if (performance.now() - started >= timeout) {
        resolve(false)
      } else {
        requestAnimationFrame(tick)
      }
    }
    requestAnimationFrame(tick)
  })
}
