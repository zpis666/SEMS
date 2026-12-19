import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import StatCard from '@/components/StatCard.vue'
import { elementGlobal } from '@/test/dom'

// 视觉规范第 3、10 节：KPI 卡 = 标签 + 大数字 + 可选副文字；骨架只在加载时出现。
// 单元测试环境下动效未启用（utils/gsap.js 判定为测试运行），数字直接显示终值。
function mountCard(props) {
  return mount(StatCard, { props, global: elementGlobal })
}

describe('StatCard', () => {
  it('有值时显示数字，不显示骨架', () => {
    const wrapper = mountCard({ label: '袋总数', value: 1284 })
    expect(wrapper.find('.sems-stat-card__value').text()).toBe('1284')
    expect(wrapper.find('.sems-stat-card__skeleton').exists()).toBe(false)
  })

  it('数值更新后显示新值（无动效环境下直接落到终值）', async () => {
    const wrapper = mountCard({ label: '今日取袋数', value: 12 })
    await wrapper.setProps({ value: 13 })
    await nextTick()
    expect(wrapper.find('.sems-stat-card__value').text()).toBe('13')
  })

  it('空值显示占位符，数值与百分比文本原样显示', () => {
    expect(mountCard({ label: '袋总数' }).find('.sems-stat-card__value').text()).toBe('—')
    expect(mountCard({ label: '周转率', value: '13.0%' }).find('.sems-stat-card__value').text()).toBe('13.0%')
    expect(mountCard({ label: '袋总数', value: 0 }).find('.sems-stat-card__value').text()).toBe('0')
  })

  it('加载中显示骨架，不显示副文字', () => {
    const wrapper = mountCard({ label: '逾期订单', value: 3, hint: '需要关注', loading: true })
    expect(wrapper.find('.sems-stat-card__skeleton').exists()).toBe(true)
    expect(wrapper.find('.sems-stat-card__value').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('需要关注')
  })

  it('副文字带类型类名，tone 只给卡片加类名', () => {
    const wrapper = mountCard({ label: '可用库存', value: 8, hint: '低于预警阈值 20', hintType: 'danger', tone: 'danger' })
    expect(wrapper.find('.sems-stat-card__hint').classes()).toContain('is-danger')
    expect(wrapper.classes()).toContain('is-danger')
  })
})
