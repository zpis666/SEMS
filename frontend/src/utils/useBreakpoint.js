import { computed, readonly, ref } from 'vue'

// 响应式断点（基线第 8 章、SRS UI-02）：手机 < 768px，平板 768~1200px，桌面 > 1200px
export const MOBILE_MAX = 767
export const TABLET_MAX = 1200

const bp = ref('desktop')
let initialized = false

// 无 matchMedia（如部分测试环境）时退回视口宽度，保证仍能给出档位
function fromWidth(width) {
  if (width <= MOBILE_MAX) return 'mobile'
  if (width <= TABLET_MAX) return 'tablet'
  return 'desktop'
}

// 单例：监听器只注册一次，挂在模块级，组件卸载不需要也不会泄漏
function init() {
  if (initialized) return
  initialized = true
  if (typeof window === 'undefined') return

  if (typeof window.matchMedia !== 'function') {
    bp.value = fromWidth(window.innerWidth)
    window.addEventListener('resize', () => {
      bp.value = fromWidth(window.innerWidth)
    })
    return
  }

  const mobileQuery = window.matchMedia(`(max-width: ${MOBILE_MAX}px)`)
  const tabletQuery = window.matchMedia(`(min-width: ${MOBILE_MAX + 1}px) and (max-width: ${TABLET_MAX}px)`)
  const update = () => {
    bp.value = mobileQuery.matches ? 'mobile' : tabletQuery.matches ? 'tablet' : 'desktop'
  }
  update()
  for (const query of [mobileQuery, tabletQuery]) {
    if (typeof query.addEventListener === 'function') query.addEventListener('change', update)
    else query.addListener(update) // Safari 旧版只支持 addListener
  }
}

/**
 * 当前断点档位。返回只读 ref `bp`（'mobile' | 'tablet' | 'desktop'）与派生布尔值。
 * 页面与组件统一使用本函数，避免各自监听 resize。
 */
export function useBreakpoint() {
  init()
  const isMobile = computed(() => bp.value === 'mobile')
  const isTablet = computed(() => bp.value === 'tablet')
  const isDesktop = computed(() => bp.value === 'desktop')
  return {
    bp: readonly(bp),
    isMobile,
    isTablet,
    isDesktop,
  }
}

// 测试专用：重置单例状态，使不同用例可以各自注入 matchMedia
export function __resetBreakpointForTest() {
  initialized = false
  bp.value = 'desktop'
}
