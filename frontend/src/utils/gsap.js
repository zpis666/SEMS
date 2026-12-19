import { gsap } from 'gsap'
import { CustomEase } from 'gsap/CustomEase'
import { Flip } from 'gsap/Flip'
import { ScrollToPlugin } from 'gsap/ScrollToPlugin'
import { ScrollTrigger } from 'gsap/ScrollTrigger'

// GSAP 统一入口（动效规范见 开发计划/前端/01-视觉规范.md 第 9 节）。
// 全站常用插件与品牌缓动曲线只在这里注册；页面与组件一律从本文件取 gsap，不直接 import 'gsap'。
// DrawSVG、MotionPath、SplitText 等只在个别场景用到的插件放 motionScene.js，随所在路由分包按需加载。
// 不注册用不到的插件：没有拖拽、物理、弹性缓动与平滑滚动——动效只做揭示、位移与状态反馈。

// 单元测试跑在 jsdom 里：没有真实的逐帧时序，动画进行中的中间态只会让断言偶发失败，因此直接呈现完成态
function isTestRun() {
  return typeof import.meta !== 'undefined' && import.meta.env?.MODE === 'test'
}

// ScrollTrigger 在注册时就会调用 window.matchMedia，jsdom 与 SSR 环境没有这个 API；
// 这些环境本来就不跑动效，不注册即可（调用方在测试里同样拿到未注册的 ScrollTrigger 对象，但不会用到）
const canScroll = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && !isTestRun()

gsap.registerPlugin(CustomEase, Flip, ScrollToPlugin, ...(canScroll ? [ScrollTrigger] : []))

// 三条曲线各管一类动作，与 tokens.css 的 --sems-ease-* 取值一致：
// sems-out 入场揭示（指数出，快进慢停）；sems-soft 布局位移；sems-control 控件状态
CustomEase.create('sems-out', '0.16, 1, 0.3, 1')
CustomEase.create('sems-soft', '0.22, 1, 0.36, 1')
CustomEase.create('sems-control', '0.4, 0, 0.2, 1')

if (canScroll) {
  // 手机浏览器地址栏收展会触发 resize，忽略这类刷新以免 ScrollTrigger 抖动
  ScrollTrigger.config({ ignoreMobileResize: true })
}

gsap.defaults({ duration: 0.7, ease: 'sems-out' })

export const REDUCE_MOTION_QUERY = '(prefers-reduced-motion: reduce)'

// 用户开启"减弱动态效果"时为 true：所有动效直接落到完成态
export function prefersReducedMotion() {
  if (isTestRun() || !canScroll) return true
  return window.matchMedia(REDUCE_MOTION_QUERY).matches
}

export function motionAllowed() {
  return !prefersReducedMotion()
}

// ScrollTrigger 按内容高度定位：异步内容加载完、页面入场结束后调用；内部已去抖，可放心多次调用
let refreshTimer = 0
export function refreshScrollTriggers() {
  if (!canScroll || refreshTimer) return
  refreshTimer = window.setTimeout(() => {
    refreshTimer = 0
    ScrollTrigger.refresh()
  }, 150)
}

export { gsap, Flip, ScrollToPlugin, ScrollTrigger }
