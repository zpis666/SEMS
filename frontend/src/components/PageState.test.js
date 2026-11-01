import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import PageState from '@/components/PageState.vue'
import { elementGlobal } from '@/test/dom'

// UI-08：加载、空数据、失败三态均有明确展示，失败提供重试入口
describe('PageState', () => {
  it('失败时显示原因与重试按钮，并 emit retry', async () => {
    const wrapper = mount(PageState, {
      props: { error: '网络异常，请检查网络后重试' },
      slots: { default: '<div class="content">列表</div>' },
      global: elementGlobal,
    })
    expect(wrapper.find('[role="alert"]').text()).toContain('网络异常，请检查网络后重试')
    expect(wrapper.find('.content').exists()).toBe(false)
    const retry = wrapper.findAll('button').find((b) => b.text() === '重试')
    await retry.trigger('click')
    expect(wrapper.emitted('retry')).toHaveLength(1)
  })

  it('首屏加载且无数据时显示骨架屏，而不是空态', () => {
    const wrapper = mount(PageState, {
      props: { loading: true, empty: true, emptyText: '还没有袋' },
      global: elementGlobal,
    })
    expect(wrapper.find('.el-skeleton').exists()).toBe(true)
    expect(wrapper.text()).not.toContain('还没有袋')
  })

  it('空数据时显示说明文字，并可带操作按钮', async () => {
    const wrapper = mount(PageState, {
      props: { empty: true, emptyText: '还没有订单', emptyAction: '去扫码取袋' },
      global: elementGlobal,
    })
    expect(wrapper.text()).toContain('还没有订单')
    const action = wrapper.findAll('button').find((b) => b.text() === '去扫码取袋')
    await action.trigger('click')
    expect(wrapper.emitted('empty-action')).toHaveLength(1)
  })

  it('有数据时渲染默认插槽', () => {
    const wrapper = mount(PageState, {
      props: { empty: false },
      slots: { default: '<div class="content">列表内容</div>' },
      global: elementGlobal,
    })
    expect(wrapper.find('.content').text()).toBe('列表内容')
  })
})
