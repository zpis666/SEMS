import { afterEach, describe, expect, it } from 'vitest'
import { chartColors } from '@/components/ChartPanel.vue'

// 图表系列色只从 CSS 变量读取（视觉规范第 7 节）；ECharts 实例本身依赖 canvas，这里不挂载
describe('chartColors', () => {
  afterEach(() => {
    for (const name of ['--sems-color-primary', '--sems-chart-2', '--sems-chart-3', '--sems-chart-4', '--sems-chart-5']) {
      document.documentElement.style.removeProperty(name)
    }
  })

  it('按主色、chart-2 ~ chart-5 的顺序读取变量值', () => {
    document.documentElement.style.setProperty('--sems-color-primary', '#0F766E')
    document.documentElement.style.setProperty('--sems-chart-2', '#0EA5E9')
    document.documentElement.style.setProperty('--sems-chart-3', '#B45309')
    document.documentElement.style.setProperty('--sems-chart-4', '#7C3AED')
    document.documentElement.style.setProperty('--sems-chart-5', '#64748B')
    expect(chartColors()).toEqual(['#0F766E', '#0EA5E9', '#B45309', '#7C3AED', '#64748B'])
  })

  it('变量未定义时返回空数组，不抛错', () => {
    expect(chartColors()).toEqual([])
  })
})
