import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import BagStatusTag from '@/components/BagStatusTag.vue'
import OrderStatusTag from '@/components/OrderStatusTag.vue'
import { BAG_STATUS, ORDER_STATUS } from '@/constants/status'
import { elementGlobal } from '@/test/dom'

// UI-04：状态名与颜色只取 constants/status.js；标签带图标与文字；未知编码显示原编码 + info
describe('BagStatusTag', () => {
  it('按 constants/status.js 显示中文名与类型，并带图标', () => {
    const wrapper = mount(BagStatusTag, { props: { status: 'IDLE' }, global: elementGlobal })
    expect(wrapper.text()).toBe(BAG_STATUS.IDLE.label)
    expect(wrapper.find('.el-tag').classes()).toContain('el-tag--success')
    expect(wrapper.find('.el-icon').exists()).toBe(true)
  })

  it('八种袋状态都能渲染为对应中文名', () => {
    for (const [status, { label, type }] of Object.entries(BAG_STATUS)) {
      const wrapper = mount(BagStatusTag, { props: { status }, global: elementGlobal })
      expect(wrapper.text()).toBe(label)
      expect(wrapper.find('.el-tag').classes()).toContain(`el-tag--${type}`)
    }
  })

  it('未知编码显示原编码并使用 info 类型', () => {
    const wrapper = mount(BagStatusTag, { props: { status: 'FROZEN' }, global: elementGlobal })
    expect(wrapper.text()).toBe('FROZEN')
    expect(wrapper.find('.el-tag').classes()).toContain('el-tag--info')
    expect(wrapper.find('.el-icon').exists()).toBe(false)
  })

  it('原型链上的名字（如 constructor）不被当作状态', () => {
    const wrapper = mount(BagStatusTag, { props: { status: 'constructor' }, global: elementGlobal })
    expect(wrapper.text()).toBe('constructor')
  })
})

describe('OrderStatusTag', () => {
  it('六种订单状态渲染为对应中文名', () => {
    for (const [status, { label }] of Object.entries(ORDER_STATUS)) {
      const wrapper = mount(OrderStatusTag, { props: { status }, global: elementGlobal })
      expect(wrapper.text()).toBe(label)
    }
  })

  it('逾期是追加的小标签，不替代状态名', () => {
    const plain = mount(OrderStatusTag, { props: { status: 'IN_USE' }, global: elementGlobal })
    expect(plain.text()).toBe('使用中')
    expect(plain.find('[data-overdue]').exists()).toBe(false)

    const overdue = mount(OrderStatusTag, { props: { status: 'IN_USE', overdue: true }, global: elementGlobal })
    expect(overdue.text()).toContain('使用中')
    expect(overdue.text()).toContain('逾期')
    expect(overdue.find('[data-overdue]').exists()).toBe(true)
  })
})
