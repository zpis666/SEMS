import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import Timeline from '@/components/Timeline.vue'
import { elementGlobal } from '@/test/dom'

// 流转时间线：兼容 TimelineVO（time / stationId / operatorRole）与 BagTraceVO（createdAt / stationName / operatorNickname）
describe('Timeline', () => {
  it('TimelineVO 形态：时间、事件、前后状态与站点，RECYCLE 按前态区分文案', () => {
    const wrapper = mount(Timeline, {
      props: {
        items: [
          {
            time: '2026-11-01T09:30:00',
            event: 'BORROW',
            fromStatus: 'IDLE',
            toStatus: 'DELIVERING',
            stationId: 3,
            operatorRole: 'USER',
            remark: null,
          },
          { time: '2026-11-01 10:00:00', event: 'RECYCLE', fromStatus: 'LOST', toStatus: 'RECYCLING', stationId: 3 },
        ],
      },
      global: elementGlobal,
    })
    const text = wrapper.text()
    expect(text).toContain('扫码取袋')
    expect(text).toContain('2026-11-01 09:30:00')
    expect(text).toContain('站点 3')
    expect(text).toContain('普通用户')
    expect(text).toContain('回收找回')
  })

  it('BagTraceVO 形态：createdAt、站点名与操作人昵称', () => {
    const wrapper = mount(Timeline, {
      props: {
        items: [
          {
            createdAt: '2026-11-01 08:00:00',
            event: 'STOCK_IN',
            fromStatus: 'PENDING_IN',
            toStatus: 'IDLE',
            stationName: '东区站',
            operatorNickname: '东区站管理员',
            remark: '首次入库',
          },
        ],
      },
      global: elementGlobal,
    })
    const text = wrapper.text()
    expect(text).toContain('2026-11-01 08:00:00')
    expect(text).toContain('东区站 · 东区站管理员')
    expect(text).toContain('首次入库')
    expect(text).toContain('新袋入库')
  })

  it('没有记录时显示空提示', () => {
    const wrapper = mount(Timeline, { props: { items: [] }, global: elementGlobal })
    expect(wrapper.text()).toContain('暂无流转记录')
  })
})
