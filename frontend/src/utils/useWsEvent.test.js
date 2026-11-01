import { createPinia, setActivePinia } from 'pinia'
import { mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { throttle, useWsEvent } from '@/utils/useWsEvent'
import { useWsStore } from '@/stores/ws'

beforeEach(() => {
  vi.useFakeTimers()
  setActivePinia(createPinia())
})

afterEach(() => {
  vi.useRealTimers()
})

// UT-FE：组合式订阅与节流（SDS 7.3.5）
describe('useWsEvent', () => {
  it('挂载时订阅，卸载后自动解绑', () => {
    const handler = vi.fn()
    const Probe = defineComponent({
      setup() {
        useWsEvent('ORDER_CHANGED', handler)
        return () => h('div')
      },
    })
    const wrapper = mount(Probe, { global: { plugins: [createPinia()] } })
    const ws = useWsStore()

    ws.publish('ORDER_CHANGED', { orderNo: 'OD1' })
    expect(handler).toHaveBeenCalledWith({ orderNo: 'OD1' })

    wrapper.unmount()
    ws.publish('ORDER_CHANGED', { orderNo: 'OD2' })
    expect(handler).toHaveBeenCalledTimes(1)
  })
})

describe('throttle', () => {
  it('首次调用立即执行，窗口内的调用合并为窗口结束时的一次（使用最后一次参数）', () => {
    const fn = vi.fn()
    const run = throttle(fn, 3000)

    run('a')
    expect(fn).toHaveBeenCalledTimes(1)
    expect(fn).toHaveBeenLastCalledWith('a')

    run('b')
    run('c')
    expect(fn).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(2999)
    expect(fn).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(1)
    expect(fn).toHaveBeenCalledTimes(2)
    expect(fn).toHaveBeenLastCalledWith('c')
  })

  it('两次执行间隔至少 ms', () => {
    const fn = vi.fn()
    const run = throttle(fn, 3000)
    run()
    vi.advanceTimersByTime(3000)
    run()
    expect(fn).toHaveBeenCalledTimes(2)
    run()
    expect(fn).toHaveBeenCalledTimes(2)
    vi.advanceTimersByTime(3000)
    expect(fn).toHaveBeenCalledTimes(3)
  })

  it('cancel 取消尚未执行的尾调用', () => {
    const fn = vi.fn()
    const run = throttle(fn, 3000)
    run()
    run()
    run.cancel()
    vi.advanceTimersByTime(5000)
    expect(fn).toHaveBeenCalledTimes(1)
  })
})
