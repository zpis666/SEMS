import { describe, expect, it } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import OneTimePasswordDialog from '@/views/platform/components/OneTimePasswordDialog.vue'
import { elementGlobal } from '@/test/dom'

// PG-19：初始密码只展示一次；无口令时不渲染口令区域；关闭即发出 close 让父组件清空
const global = { ...elementGlobal, stubs: { teleport: true } }

describe('OneTimePasswordDialog', () => {
  it('展示口令与手机号，并提示关闭后无法再次查看', async () => {
    const wrapper = mount(OneTimePasswordDialog, {
      props: { modelValue: true, title: '新账号初始密码', phone: '13800000009', password: 'Init1234x' },
      global,
    })
    await flushPromises()
    expect(wrapper.find('[data-testid="one-time-password"]').text()).toBe('Init1234x')
    expect(wrapper.text()).toContain('关闭后无法再次查看')
    wrapper.unmount()
  })

  it('没有口令时不渲染口令区域', async () => {
    const wrapper = mount(OneTimePasswordDialog, {
      props: { modelValue: true, password: '' },
      global,
    })
    await flushPromises()
    expect(wrapper.find('[data-testid="one-time-password"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('点击关闭按钮发出 close 与 update:modelValue=false', async () => {
    const wrapper = mount(OneTimePasswordDialog, {
      props: { modelValue: true, password: 'Init1234x' },
      global,
    })
    await flushPromises()
    const button = wrapper.findAll('button').find((b) => b.text().includes('我已记录'))
    expect(button).toBeDefined()
    await button.trigger('click')
    expect(wrapper.emitted('close')).toHaveLength(1)
    expect(wrapper.emitted('update:modelValue')).toEqual([[false]])
    wrapper.unmount()
  })
})
