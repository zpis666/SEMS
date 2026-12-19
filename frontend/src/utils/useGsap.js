import { onMounted, onUnmounted } from 'vue'
import { gsap, motionAllowed, REDUCE_MOTION_QUERY } from './gsap'

// 组件内的 GSAP 上下文：挂载后创建 gsap.context 并把选择器限定在 scope 内，卸载时 revert，
// 避免动画继续跑在已分离的节点上。
//
//   const root = ref(null)
//   const { run, runOr, q } = useGsap(root, ({ q }) => { gsap.from(q('.item'), { autoAlpha: 0, stagger: 0.07 }) })
//   run(() => gsap.to(el, { x: 10 }))                 // 只放动画：动效关闭时是空操作
//   runOr(() => slideTo(x), () => gsap.set(el, { x })) // 动画 + 状态：动效关闭时执行第二个（直接就位）
//   const [first] = q('.item')                          // 取作用域内的真实元素
//
// run() 用 Context.add() 实现：它把回调放进该上下文里执行，期间创建的补间与 ScrollTrigger 都登记到
// 上下文，revert 时一并清理（@gsap/react 的 contextSafe 就是包了一层这个）。注意 GSAP 核心的 Context
// 本身没有 contextSafe 方法，不要照搬 React 版的写法。
//
// 系统"减弱动态效果"开启时（含运行中切换）上下文整体 revert，组件回到完成态；单元测试下同样不建上下文。
// 所以：凡是有"终态"的逻辑（指示器就位、选中底板、数字落值）都要用 runOr 给出不动画的等价写法，
// 不能只写 run——否则动效关闭时界面会缺一块。
export function useGsap(scopeRef, setup) {
  let ctx = null
  let mql = null

  // 作用域选择器：scope 未挂载时返回空数组
  const q = (selector) => (scopeRef?.value ? gsap.utils.selector(scopeRef.value)(selector) : [])

  // 只放动画：动效未启用时什么都不做
  const run = (fn) => {
    if (!ctx || typeof fn !== 'function') return undefined
    return ctx.add(fn)
  }

  // 动画 + 状态：动效启用时执行 animate，否则执行 still（通常用 gsap.set 直接就位）
  const runOr = (animate, still) => {
    if (ctx) return typeof animate === 'function' ? ctx.add(animate) : undefined
    return typeof still === 'function' ? still() : undefined
  }

  const destroy = () => {
    ctx?.revert()
    ctx = null
  }

  // 按当前偏好建/撤上下文；偏好变化时由 matchMedia 的 change 事件再次调用
  const sync = () => {
    if (!motionAllowed() || mql?.matches) {
      destroy()
      return
    }
    if (!ctx && scopeRef?.value) {
      ctx = gsap.context(() => {
        if (typeof setup === 'function') setup({ q })
      }, scopeRef.value)
    }
  }

  onMounted(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    mql = window.matchMedia(REDUCE_MOTION_QUERY)
    if (typeof mql.addEventListener === 'function') mql.addEventListener('change', sync)
    else if (typeof mql.addListener === 'function') mql.addListener(sync)
    sync()
  })

  onUnmounted(() => {
    if (mql) {
      if (typeof mql.removeEventListener === 'function') mql.removeEventListener('change', sync)
      else if (typeof mql.removeListener === 'function') mql.removeListener(sync)
      mql = null
    }
    destroy()
  })

  return { run, runOr, q, get active() { return ctx !== null } }
}
