import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import ScanInput from '@/components/ScanInput.vue'
import { elementGlobal, installViewport } from '@/test/dom'
import { makeBagCode } from '@/test/bagCode'

// UI-07 / SDS 10.6.2：连续扫码清单的校验、去重、上限与删除
const A = makeBagCode('L', '2609', '00001')
const B = makeBagCode('M', '2609', '00002')
const C = makeBagCode('S', '2609', '00003')

async function typeAndEnter(wrapper, text) {
  const input = wrapper.find('input')
  await input.setValue(text)
  await input.trigger('keydown', { key: 'Enter' })
}

function hintText(wrapper) {
  const hint = wrapper.find('.sems-scan-input__hint')
  return hint.exists() ? hint.text() : ''
}

function mountInput(props) {
  installViewport(1440)
  return mount(ScanInput, {
    props: { allowCamera: false, ...props },
    global: elementGlobal,
  })
}

describe('ScanInput', () => {
  it('回车后加入合法袋码（大小写与空白先规范化），并 emit 新数组', async () => {
    const wrapper = mountInput({ modelValue: [] })
    await typeAndEnter(wrapper, ` ${A.toLowerCase()} `)
    expect(wrapper.emitted('update:modelValue')).toEqual([[[A]]])
    expect(hintText(wrapper)).toBe('')
  })

  it('校验位不对的袋码即时提示且不加入', async () => {
    const wrapper = mountInput({ modelValue: [] })
    const broken = A.slice(0, -1) + (A.endsWith('0') ? '1' : '0')
    await typeAndEnter(wrapper, broken)
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    expect(hintText(wrapper)).toContain('格式或校验位不正确')
  })

  it('重复扫描即时提示且不重复加入', async () => {
    const wrapper = mountInput({ modelValue: [A] })
    await typeAndEnter(wrapper, A)
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    expect(hintText(wrapper)).toContain('已在清单中')
  })

  it('超过上限（max）即时提示且不加入', async () => {
    const wrapper = mountInput({ modelValue: [A, B], max: 2 })
    await typeAndEnter(wrapper, C)
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    expect(hintText(wrapper)).toContain('清单最多 2 只')
  })

  it('逐条删除与清空：emit 去掉对应袋码后的数组', async () => {
    const wrapper = mountInput({ modelValue: [A, B, C] })
    expect(wrapper.findAll('[data-testid="scan-item"]')).toHaveLength(3)
    const deleteButtons = wrapper.findAll('.sems-scan-list__item button')
    await deleteButtons[1].trigger('click')
    expect(wrapper.emitted('update:modelValue')[0]).toEqual([[A, C]])

    const clearButton = wrapper.findAll('button').find((b) => b.text() === '清空')
    await clearButton.trigger('click')
    expect(wrapper.emitted('update:modelValue').at(-1)).toEqual([[]])
  })

  it('setCodes 去重并截断到上限（仅保留失败项的回填）', () => {
    const wrapper = mountInput({ modelValue: [], max: 2 })
    wrapper.vm.setCodes([A, A, B, C])
    expect(wrapper.emitted('update:modelValue')[0]).toEqual([[A, B]])
  })

  it('清单为空时显示说明文字，且没有清空按钮', () => {
    const wrapper = mountInput({ modelValue: [] })
    expect(wrapper.text()).toContain('清单为空')
    expect(wrapper.findAll('button').some((b) => b.text() === '清空')).toBe(false)
  })
})
