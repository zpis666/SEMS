import { onMounted, onUnmounted } from 'vue'
import { useWsStore } from '@/stores/ws'

// 组合式订阅：挂载时订阅本地事件，卸载时自动解绑（SDS 7.3.5）
// 页面用法：useWsEvent('ORDER_CHANGED', reload)；useWsEvent('ws:resync', reload)
export function useWsEvent(type, handler) {
  const ws = useWsStore()
  let off = null
  onMounted(() => {
    off = ws.subscribe(type, handler)
  })
  onUnmounted(() => {
    off?.()
    off = null
  })
}

// 节流（首调立即执行，窗口内后续调用合并为窗口结束时的一次执行）。
// 看板 DASHBOARD_CHANGED 两次重拉间隔至少 3 秒（SDS 7.3.5）
export function throttle(fn, ms) {
  let last = 0
  let timer = null
  let pendingArgs = null

  const invoke = () => {
    timer = null
    last = Date.now()
    const args = pendingArgs
    pendingArgs = null
    fn(...args)
  }

  const throttled = (...args) => {
    pendingArgs = args
    const wait = ms - (Date.now() - last)
    if (wait <= 0) {
      clearTimeout(timer)
      invoke()
    } else if (!timer) {
      timer = setTimeout(invoke, wait)
    }
  }

  throttled.cancel = () => {
    clearTimeout(timer)
    timer = null
    pendingArgs = null
  }
  return throttled
}
