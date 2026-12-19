import { onUnmounted } from 'vue'
import { gsap, motionAllowed } from './gsap'

// 场景类插件按需加载：描边（DrawSVG）、沿路径运动（MotionPath）、文字拆分（SplitText）、
// 路径变形（MorphSVG）、打字（TextPlugin）、乱码还原（ScrambleText）只在登录品牌区、
// 用户端首页等少数页面用到，首次调用时才下载并注册，不进首屏包。
// 返回 Promise<{ DrawSVGPlugin, MotionPathPlugin, SplitText, MorphSVGPlugin, TextPlugin, ScrambleTextPlugin }>；
// reduced-motion 或单元测试下 resolve null（调用方保持完成态，不建动画）。
let loading = null

const SCENE_PLUGINS = [
  () => import('gsap/DrawSVGPlugin'),
  () => import('gsap/MotionPathPlugin'),
  () => import('gsap/SplitText'),
  () => import('gsap/MorphSVGPlugin'),
  () => import('gsap/TextPlugin'),
  () => import('gsap/ScrambleTextPlugin'),
]

export function loadScenePlugins() {
  if (!motionAllowed()) return Promise.resolve(null)
  if (!loading) {
    loading = Promise.all(SCENE_PLUGINS.map((load) => load())).then((modules) => {
      const [DrawSVGPlugin, MotionPathPlugin, SplitText, MorphSVGPlugin, TextPlugin, ScrambleTextPlugin] = modules.map(
        (module) => Object.values(module)[0],
      )
      gsap.registerPlugin(DrawSVGPlugin, MotionPathPlugin, SplitText, MorphSVGPlugin, TextPlugin, ScrambleTextPlugin)
      return { DrawSVGPlugin, MotionPathPlugin, SplitText, MorphSVGPlugin, TextPlugin, ScrambleTextPlugin }
    })
  }
  return loading
}

// 插件是异步加载的，加载完成时组件可能已经卸载：调用方用 alive.alive 判断是否还要建动画
export function useAlive() {
  const flag = { alive: true }
  onUnmounted(() => {
    flag.alive = false
  })
  return flag
}
