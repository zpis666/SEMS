<script setup>
import { computed, onMounted, onUnmounted, reactive, ref } from 'vue'
import { gsap, motionAllowed, prefersReducedMotion, REDUCE_MOTION_QUERY } from '@/utils/gsap'
import { useGsap } from '@/utils/useGsap'
import { loadScenePlugins, useAlive } from '@/utils/motionScene'

// 登录/注册品牌区的循环示意（视觉规范 §9.2 的登录时刻）：
// 一只袋子沿「取袋 → 投递 → 回收 → 消毒 → 回到货架」的环路运动——
// DrawSVG 描出走过的弧线，MotionPath 让袋子沿路径前进，节点依次点亮，中心显示当前环节。
// 循环周期约 4.9 秒；减弱动态效果或插件加载失败时停在完成态（整圈描好、全部节点点亮）。
const CX = 230
const CY = 230
const R = 142
const PATH = 'M 230 88 A 142 142 0 0 1 230 372 A 142 142 0 0 1 230 88'

const NODE_DEFS = [
  { key: 'pick', label: '取袋', angle: 0, dx: 0, dy: -36, anchor: 'middle' },
  { key: 'send', label: '投递', angle: 72, dx: 24, dy: 4, anchor: 'start' },
  { key: 'recycle', label: '回收', angle: 144, dx: 0, dy: 54, anchor: 'middle' },
  { key: 'disinfect', label: '消毒', angle: 216, dx: 0, dy: 54, anchor: 'middle' },
  { key: 'shelf', label: '回到货架', angle: 288, dx: -24, dy: 4, anchor: 'end' },
]

function pointAt(angle) {
  const rad = (angle * Math.PI) / 180
  return {
    x: Number((CX + R * Math.sin(rad)).toFixed(2)),
    y: Number((CY - R * Math.cos(rad)).toFixed(2)),
  }
}

const SEG = 0.76
const HOLD = 0.14

const root = ref(null)
const arcEl = ref(null)
const bagEl = ref(null)
const alive = useAlive()
// 初始按当前偏好决定：动效关闭时直接呈现完成态（全部节点点亮、袋子停在取袋处）
const motion = ref(motionAllowed())
const active = ref(0)
const nodes = reactive(
  NODE_DEFS.map((def) => ({
    ...def,
    ...pointAt(def.angle),
    on: !motion.value,
  })),
)
const centerLabel = computed(() => nodes[active.value]?.label ?? '循环')

function markOnly(index) {
  active.value = index
  nodes.forEach((node, i) => {
    node.on = i === index
  })
}

function markAll() {
  nodes.forEach((node) => {
    node.on = true
  })
  active.value = 0
}

const { run } = useGsap(root, () => {
  const arc = arcEl.value
  const bag = bagEl.value
  if (!arc || !bag) return
  markOnly(0)

  loadScenePlugins()
    .then((plugins) => {
      if (!plugins || !alive.alive) return
      run(() => {
        gsap.set(arc, { autoAlpha: 1 })
        gsap.set(bag, { autoAlpha: 1 })
        const path = { path: arc, align: arc, alignOrigin: [0.5, 0.5] }
        const tl = gsap.timeline({ repeat: -1, repeatDelay: 0.35 })
        tl.call(() => markOnly(0), null, 0)
        let t = 0
        for (let i = 0; i < nodes.length; i += 1) {
          const from = i / nodes.length
          const to = (i + 1) / nodes.length
          const first = i === 0
          // 弧线只描到当前进度；第一段立即落到起点
          tl.fromTo(
            arc,
            { drawSVG: `0% ${(from * 100).toFixed(1)}%` },
            { drawSVG: `0% ${(to * 100).toFixed(1)}%`, duration: SEG, ease: 'sems-soft', immediateRender: first },
            t,
          )
          tl.fromTo(
            bag,
            { motionPath: { ...path, start: from, end: from } },
            { motionPath: { ...path, start: from, end: to }, duration: SEG, ease: 'sems-soft', immediateRender: first },
            t,
          )
          tl.call(() => markOnly((i + 1) % nodes.length), null, t + SEG)
          t += SEG + HOLD
        }
      })
    })
    .catch(() => {
      // 场景插件加载失败：退回静止完成态，页面不缺内容
      motion.value = false
      markAll()
    })
})

let mql = null
function onPrefsChange() {
  motion.value = !prefersReducedMotion()
  if (!motion.value) markAll()
}
onMounted(() => {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
  mql = window.matchMedia(REDUCE_MOTION_QUERY)
  if (typeof mql.addEventListener === 'function') mql.addEventListener('change', onPrefsChange)
  else if (typeof mql.addListener === 'function') mql.addListener(onPrefsChange)
})
onUnmounted(() => {
  if (!mql) return
  if (typeof mql.removeEventListener === 'function') mql.removeEventListener('change', onPrefsChange)
  else if (typeof mql.removeListener === 'function') mql.removeListener(onPrefsChange)
  mql = null
})
</script>

<template>
  <div
    ref="root"
    class="sems-loop"
  >
    <svg
      class="sems-loop__svg"
      viewBox="0 0 460 470"
      role="presentation"
      aria-hidden="true"
    >
      <circle
        class="sems-loop__inner"
        :cx="CX"
        :cy="CY"
        :r="R - 48"
      />
      <path
        class="sems-loop__track"
        :d="PATH"
      />
      <path
        ref="arcEl"
        class="sems-loop__arc"
        :class="{ 'is-animated': motion }"
        :d="PATH"
      />

      <g
        v-for="node in nodes"
        :key="node.key"
        class="sems-loop__node"
        :class="{ 'is-on': node.on }"
        :transform="`translate(${node.x} ${node.y})`"
      >
        <circle
          class="sems-loop__halo"
          r="15"
        />
        <circle
          class="sems-loop__dot"
          r="5.5"
        />
        <text
          class="sems-loop__label"
          :x="node.dx"
          :y="node.dy"
          :text-anchor="node.anchor"
        >{{ node.label }}</text>
      </g>

      <g class="sems-loop__center">
        <text
          class="sems-loop__center-main"
          :x="CX"
          :y="CY - 2"
          text-anchor="middle"
        >{{ centerLabel }}</text>
        <text
          class="sems-loop__center-sub"
          :x="CX"
          :y="CY + 20"
          text-anchor="middle"
        >循环使用</text>
      </g>

      <g
        ref="bagEl"
        class="sems-loop__bag"
        :class="{ 'is-animated': motion }"
        :transform="motion ? undefined : `translate(${nodes[0].x} ${nodes[0].y})`"
      >
        <path
          class="sems-loop__bag-handle"
          d="M -9 -14 C -9 -30 9 -30 9 -14"
        />
        <rect
          class="sems-loop__bag-body"
          x="-21"
          y="-14"
          width="42"
          height="42"
          rx="10"
        />
        <path
          class="sems-loop__bag-seam"
          d="M -21 2 H 21"
        />
        <rect
          class="sems-loop__bag-mark"
          x="-7"
          y="10"
          width="14"
          height="9"
          rx="2"
        />
      </g>
    </svg>

    <p class="sems-loop__steps">
      取袋 · 投递 · 回收 · 消毒 · 回到货架
    </p>
  </div>
</template>

<style scoped>
.sems-loop {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--sems-space-2);
  width: 100%;
  min-width: 0;
}

.sems-loop__svg {
  display: block;
  width: 100%;
  max-width: 430px;
  height: auto;
  overflow: visible;
}

.sems-loop__inner {
  fill: none;
  stroke: var(--sems-on-ink-line);
  stroke-width: 1;
  stroke-dasharray: 1 7;
  stroke-linecap: round;
}

.sems-loop__track {
  fill: none;
  stroke: var(--sems-on-ink-line);
  stroke-width: 1.5;
}

.sems-loop__arc {
  fill: none;
  stroke: var(--sems-color-primary-bright);
  stroke-width: 2;
  stroke-linecap: round;
}

.sems-loop__arc.is-animated {
  opacity: 0;
}

.sems-loop__halo {
  fill: var(--sems-color-primary-bright);
  opacity: 0;
  transition: opacity 520ms var(--sems-ease-control);
}

.sems-loop__dot {
  fill: var(--sems-ink);
  stroke: var(--sems-on-ink-muted);
  stroke-width: 1.5;
  transition:
    fill 420ms var(--sems-ease-control),
    stroke 420ms var(--sems-ease-control);
}

.sems-loop__node.is-on .sems-loop__halo {
  opacity: 0.2;
}

.sems-loop__node.is-on .sems-loop__dot {
  fill: var(--sems-color-primary-bright);
  stroke: var(--sems-color-primary-bright);
}

.sems-loop__label {
  font-size: 13px;
  fill: var(--sems-on-ink-muted);
  transition: fill 420ms var(--sems-ease-control);
}

.sems-loop__node.is-on .sems-loop__label {
  fill: var(--sems-on-ink);
  font-weight: 600;
}

.sems-loop__center-main {
  font-size: 21px;
  font-weight: 600;
  letter-spacing: 0.04em;
  fill: var(--sems-on-ink);
}

.sems-loop__center-sub {
  font-size: 11px;
  letter-spacing: 0.2em;
  fill: var(--sems-on-ink-muted);
}

.sems-loop__bag.is-animated {
  opacity: 0;
}

.sems-loop__bag-handle {
  fill: none;
  stroke: var(--sems-color-primary-bright);
  stroke-width: 1.6;
  stroke-linecap: round;
}

.sems-loop__bag-body {
  fill: var(--sems-ink-raised);
  stroke: var(--sems-color-primary-bright);
  stroke-width: 1.6;
}

.sems-loop__bag-seam {
  fill: none;
  stroke: var(--sems-on-ink-line);
  stroke-width: 1.2;
}

.sems-loop__bag-mark {
  fill: var(--sems-color-primary-bright);
  opacity: 0.9;
}

.sems-loop__steps {
  margin: 0;
  font-size: var(--sems-text-xs);
  letter-spacing: 0.08em;
  color: var(--sems-on-ink-muted);
}
</style>
