import { gsap, ScrollToPlugin, refreshScrollTriggers } from './gsap'
import { canTweenNumbers, formatDisplayNumber, parseDisplayNumber } from './numberTween'

// 动效预设（动效规范见 开发计划/前端/01-视觉规范.md 第 9 节）。全站只用一套"语法"：
// 一条入场曲线、只向上入场、位移 14px、同屏内容最晚 240ms 内到齐、不弹跳不过冲。
// 预设都返回补间实例，调用方需要时可暂停、改进度或 kill。

export const REVEAL = Object.freeze({ y: 14, duration: 0.7, stagger: 0.07 })

// 入场结束即清掉内联样式，让 CSS 重新接管（残留的 transform 会让 position: fixed 的后代失去视口定位）
const CLEAR = 'transform,opacity,visibility'

// 一页直接子块超过这个数时整页作为一组入场，避免"每块各自进场"的模板感
const MAX_REVEAL_BLOCKS = 6

export function revealUp(targets, vars = {}) {
  return gsap.from(targets, {
    y: REVEAL.y,
    autoAlpha: 0,
    duration: REVEAL.duration,
    ease: 'sems-out',
    clearProps: CLEAR,
    ...vars,
  })
}

// 页面入场：按页面的直接子块（标题行 → 筛选 → 内容卡）错落出现
export function pageReveal(root, vars = {}) {
  if (!root) return null
  const blocks = root.children ? gsap.utils.toArray(root.children) : []
  if (blocks.length === 0 || blocks.length > MAX_REVEAL_BLOCKS) {
    return revealUp(root, vars)
  }
  return revealUp(blocks, { stagger: { amount: 0.24 }, ...vars })
}

// 页面退场：轻微上移并淡出，时长压到 160ms，不拖慢切换
export function pageExit(root, vars = {}) {
  if (!root) return null
  return gsap.to(root, { y: -8, autoAlpha: 0, duration: 0.16, ease: 'sems-control', ...vars })
}

// 在两个展示值之间补间数字（"0" → "1,284"），每帧回调整理后的文本。
// 起点与终点格式不一致时从 0 起；终点不是数字则直接给出终值。
export function tweenDisplayNumber({ from, to, duration = 0.9, delay = 0, onUpdate, onComplete }) {
  const target = parseDisplayNumber(to)
  if (!target) {
    onUpdate?.(to)
    onComplete?.()
    return null
  }
  const fromParsed = parseDisplayNumber(from)
  const startValue = fromParsed && canTweenNumbers(from, to) ? fromParsed.value : 0
  // pipe：进度 → 起点/终点线性插值 → 收到目标小数位 → 拼回带千分位与单位的文本
  const toText = gsap.utils.pipe(
    gsap.utils.interpolate(startValue, target.value),
    gsap.utils.snap(1 / 10 ** target.decimals),
    (value) => formatDisplayNumber(target, value),
  )
  const state = { progress: 0 }
  return gsap.to(state, {
    progress: 1,
    duration,
    delay,
    ease: 'sems-soft',
    onUpdate: () => onUpdate?.(toText(state.progress)),
    onComplete,
  })
}

// 抖动：只用于"输入被拒绝"这一类反馈，幅度小、时长短，结束回到原位
export function shake(el, vars = {}) {
  if (!el) return null
  return gsap
    .timeline(vars)
    .to(el, { x: -6, duration: 0.06, ease: 'none' })
    .to(el, { x: 6, duration: 0.09, ease: 'none' })
    .to(el, { x: -4, duration: 0.09, ease: 'none' })
    .to(el, { x: 0, duration: 0.16, ease: 'sems-out', clearProps: 'x' })
}

// 把区块滚到顶栏下方（如批量结果出现后滚到结果摘要）；reduced-motion 下由 CSS 侧直接跳转
export function scrollToBlock(target, { offset = 16, duration = 0.6 } = {}) {
  if (!target) return null
  return gsap.to(window, { duration, ease: 'sems-soft', scrollTo: { y: target, offsetY: offset } })
}

// 页签指示器（下划线或药丸）：只动 x 与 scaleX，不触发布局。
// place 立即就位（首次挂载、尺寸变化），move 补间过去。
export function createIndicator(indicator) {
  const metrics = (tab) => {
    if (!indicator || !tab) return null
    return { x: tab.offsetLeft, scaleX: tab.offsetWidth / indicator.offsetWidth || 1 }
  }
  return {
    place(tab) {
      const next = metrics(tab)
      if (next) gsap.set(indicator, { ...next, transformOrigin: 'left center' })
    },
    move(tab, vars = {}) {
      const next = metrics(tab)
      return next
        ? gsap.to(indicator, { ...next, transformOrigin: 'left center', duration: 0.4, ease: 'sems-soft', ...vars })
        : null
    },
  }
}


export { refreshScrollTriggers, ScrollToPlugin }
