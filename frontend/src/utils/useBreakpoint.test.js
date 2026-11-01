import { beforeEach, describe, expect, it } from 'vitest'
import { __resetBreakpointForTest, useBreakpoint } from '@/utils/useBreakpoint'
import { installViewport } from '@/test/dom'

// UI-02：< 768 手机，768~1200 平板，> 1200 桌面；单例监听
describe('useBreakpoint', () => {
  let viewport

  beforeEach(() => {
    __resetBreakpointForTest()
    viewport = installViewport(1440)
  })

  it('按视口宽度给出三档，边界 767/768、1200/1201', () => {
    viewport.setWidth(390)
    let bp = useBreakpoint()
    expect(bp.bp.value).toBe('mobile')
    expect(bp.isMobile.value).toBe(true)

    __resetBreakpointForTest()
    viewport = installViewport(767)
    bp = useBreakpoint()
    expect(bp.bp.value).toBe('mobile')

    __resetBreakpointForTest()
    viewport = installViewport(768)
    bp = useBreakpoint()
    expect(bp.bp.value).toBe('tablet')
    expect(bp.isTablet.value).toBe(true)

    __resetBreakpointForTest()
    viewport = installViewport(1200)
    bp = useBreakpoint()
    expect(bp.bp.value).toBe('tablet')

    __resetBreakpointForTest()
    viewport = installViewport(1201)
    bp = useBreakpoint()
    expect(bp.bp.value).toBe('desktop')
    expect(bp.isDesktop.value).toBe(true)
  })

  it('视口变化时通过 change 事件更新档位', () => {
    const bp = useBreakpoint()
    expect(bp.bp.value).toBe('desktop')
    viewport.setWidth(390)
    expect(bp.bp.value).toBe('mobile')
    expect(bp.isMobile.value).toBe(true)
    viewport.setWidth(1000)
    expect(bp.bp.value).toBe('tablet')
  })

  it('多次调用共享同一状态（单例），不重复注册监听器', () => {
    const first = useBreakpoint()
    const second = useBreakpoint()
    viewport.setWidth(500)
    expect(first.bp.value).toBe('mobile')
    expect(second.bp.value).toBe('mobile')
  })

  it('返回的 bp 为只读引用，外部写入不改变档位', () => {
    const { bp } = useBreakpoint()
    expect(bp.value).toBe('desktop')
    // 只读代理会忽略写入并告警，档位仍由 matchMedia 决定
    const warn = console.warn
    console.warn = () => {}
    try {
      bp.value = 'mobile'
    } finally {
      console.warn = warn
    }
    expect(bp.value).toBe('desktop')
  })
})
