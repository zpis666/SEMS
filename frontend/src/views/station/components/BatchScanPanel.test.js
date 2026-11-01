import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import BatchScanPanel from '@/views/station/components/BatchScanPanel.vue'
import { elementGlobal, installViewport } from '@/test/dom'
import { makeBagCode } from '@/test/bagCode'

// F2-00 第 3 条：批量扫码页的提交按钮规则（清单为空禁用、提交中防重复、显示提交数量）
const A = makeBagCode('L', '2609', '00001')
const B = makeBagCode('M', '2609', '00002')

function mountPanel(props = {}) {
  installViewport(1440)
  return mount(BatchScanPanel, {
    props: { modelValue: [], ...props },
    global: elementGlobal,
  })
}

function submitButton(wrapper) {
  return wrapper.find('.sems-batch-scan__submit .el-button')
}

describe('BatchScanPanel', () => {
  it('清单为空时提交按钮禁用', () => {
    const wrapper = mountPanel()
    expect(submitButton(wrapper).attributes('disabled')).toBeDefined()
  })

  it('有袋码时显示提交数量并可提交，点击触发 submit', async () => {
    const wrapper = mountPanel({ modelValue: [A, B] })
    const button = submitButton(wrapper)
    expect(button.text()).toBe('提交 2 只')
    expect(button.attributes('disabled')).toBeUndefined()
    await button.trigger('click')
    expect(wrapper.emitted('submit')).toHaveLength(1)
  })

  it('allowEmpty 为真时清单为空也可提交（调拨只点出库完成）', async () => {
    const wrapper = mountPanel({ allowEmpty: true, submitLabel: '提交并完成出库' })
    const button = submitButton(wrapper)
    expect(button.text()).toBe('提交并完成出库')
    expect(button.attributes('disabled')).toBeUndefined()
  })

  it('提交中按钮 loading 且禁用，防止重复点击', async () => {
    const wrapper = mountPanel({ modelValue: [A], submitting: true })
    const button = submitButton(wrapper)
    expect(button.attributes('disabled')).toBeDefined()
    expect(button.classes()).toContain('is-loading')
  })

  it('页面前置条件未满足（disabled）时整体禁用', () => {
    const wrapper = mountPanel({ modelValue: [A], disabled: true })
    expect(submitButton(wrapper).attributes('disabled')).toBeDefined()
  })
})
