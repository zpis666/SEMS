<script>
// 系列色只从 CSS 变量读取（视觉规范第 7 节），JS 中不写十六进制。
// 与 <script setup> 并存，因为 script setup 不允许具名导出。
const CHART_COLOR_VARS = ['--sems-color-primary', '--sems-chart-2', '--sems-chart-3', '--sems-chart-4', '--sems-chart-5']

export function chartColors() {
  if (typeof window === 'undefined' || typeof getComputedStyle !== 'function') return []
  const style = getComputedStyle(document.documentElement)
  return CHART_COLOR_VARS.map((name) => style.getPropertyValue(name).trim()).filter(Boolean)
}
</script>

<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import * as echarts from 'echarts/core'
import { BarChart, LineChart, PieChart } from 'echarts/charts'
import { GridComponent, LegendComponent, TitleComponent, TooltipComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'

// ECharts 按需引入（视觉规范第 7 节、SDS 10.6.3）：只注册看板用到的图表与组件
echarts.use([LineChart, BarChart, PieChart, GridComponent, TooltipComponent, LegendComponent, TitleComponent, CanvasRenderer])

// 图表容器：初始化、ResizeObserver 自适应、卸载时 dispose
const props = defineProps({
  option: {
    type: Object,
    default: () => ({}),
  },
  // 为空时使用样式表高度（桌面 320px，手机 260px）
  height: {
    type: String,
    default: '',
  },
  loading: {
    type: Boolean,
    default: false,
  },
})

const el = ref(null)
let chart = null
let observer = null

function render() {
  if (!chart) return
  // notMerge：每次以完整配置覆盖，避免旧系列残留
  chart.setOption({ color: chartColors(), ...props.option }, true)
}

onMounted(() => {
  chart = echarts.init(el.value, null, { renderer: 'canvas' })
  render()
  if (typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(() => chart?.resize())
    observer.observe(el.value)
  }
})

watch(() => props.option, render, { deep: true })

onBeforeUnmount(() => {
  observer?.disconnect()
  observer = null
  chart?.dispose()
  chart = null
})
</script>

<template>
  <div
    v-loading="loading"
    class="sems-chart-panel"
    :style="height ? { height } : null"
  >
    <div
      ref="el"
      class="sems-chart-panel__canvas"
    />
  </div>
</template>

<style scoped>
.sems-chart-panel {
  position: relative;
  width: 100%;
  height: 320px;
  min-width: 0;
}

.sems-chart-panel__canvas {
  width: 100%;
  height: 100%;
}

@media (max-width: 767px) {
  .sems-chart-panel {
    height: 260px;
  }
}
</style>
