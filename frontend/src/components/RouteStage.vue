<script setup>
import { onUnmounted } from 'vue'
import { gsap, motionAllowed } from '@/utils/gsap'
import { pageExit, pageReveal, refreshScrollTriggers } from '@/utils/motion'
import { stageLeaveStarted, stageSettled, waitForHandover } from '@/utils/stage'

// 页面转场（动效规范第 9.3 节）：旧页面 160ms 内淡出，新页面整体上移 14px 淡入。
// 用 Vue Router 官方的 RouterView 插槽 + <Transition mode="out-in">：旧页面退完，新页面才创建。
// 全站只有这一种转场：没有方向、缩放、翻转。
//
// 两层作用域（scope）：
//   layout  App 根组件用。key 取顶层路由：只有换布局（登录 → 应用、应用 → 403…）才转场。
//           换布局时旧布局淡出、新布局直接出现——新布局里的页面是首次挂载，不播入场，
//           避免外壳与页面同时上移（位移叠加）。同一布局内切页时 key 不变，外壳不重建、不闪动。
//   page    各布局内部用。key 取 route.path：每次换页都转场；查询参数变化（页签、筛选）不转场。
//           入场前等路由把滚动位置处理完（utils/stage.js），页面一出现就在正确的滚动位置。
//
// reduced-motion（及单元测试）下不挂 Transition，页面直接呈现完成态。
const props = defineProps({
  scope: {
    type: String,
    default: 'page',
    validator: (v) => ['layout', 'page'].includes(v),
  },
})

const animated = motionAllowed()

const stageKey = (route) => (props.scope === 'layout' ? (route.matched[0]?.path ?? route.path) : route.path)

// 本舞台登记的退场令牌：舞台被卸载时这些退场不会再有新页面接手，必须销账，否则路由滚动会一直等到超时
const own = new Set()
let alive = true

function settle(token) {
  own.delete(token)
  stageSettled(token)
}

onUnmounted(() => {
  alive = false
  for (const token of [...own]) settle(token)
})

// 钩子里一旦出错，done() 不会被调用，页面会停在空白态；这里兜底保证切换总能完成
function safely(fn) {
  return (el, done) => {
    const fail = (err) => {
      console.error('[route-stage] 转场失败，已直接切换', err)
      gsap.set(el, { clearProps: 'transform,opacity,visibility' })
      done?.()
    }
    try {
      Promise.resolve(fn(el, done)).catch(fail)
    } catch (err) {
      fail(err)
    }
  }
}

const onLeave = safely((el, done) => {
  const token = stageLeaveStarted()
  own.add(token)
  pageExit(el, { onComplete: done })
})

const onEnter = safely(async (el, done) => {
  for (const token of [...own]) settle(token)
  // 换布局：新布局直接出现，不再等滚动（它内部的页面是首次挂载，没有入场动画）
  if (props.scope === 'layout') {
    done()
    return
  }
  // 滚动就位前先不显示；正常情况下路由在下一个微任务里就处理完滚动
  gsap.set(el, { autoAlpha: 0 })
  await waitForHandover()
  if (!alive) return
  gsap.set(el, { clearProps: 'transform,opacity,visibility' })
  pageReveal(el, {
    onComplete: () => {
      refreshScrollTriggers()
      done()
    },
  })
})

// 退场途中又被新的导航打断：这一轮不会再有新页面进来
const onLeaveCancelled = () => {
  for (const token of [...own]) settle(token)
}
</script>

<template>
  <RouterView v-slot="{ Component, route: current }">
    <Transition
      v-if="animated"
      mode="out-in"
      :css="false"
      @leave="onLeave"
      @enter="onEnter"
      @leave-cancelled="onLeaveCancelled"
    >
      <component
        :is="Component"
        :key="stageKey(current)"
        class="sems-route-stage"
      />
    </Transition>
    <component
      :is="Component"
      v-else
      :key="stageKey(current)"
      class="sems-route-stage"
    />
  </RouterView>
</template>

<style>
/* 页面根节点：作为 flex 子项参与布局，自身不设动画（入场由 GSAP 驱动） */
.sems-route-stage {
  min-width: 0;
}
</style>
