import { beforeEach, describe, expect, it } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import AuditLogTable from '@/views/platform/components/AuditLogTable.vue'
import { __resetBreakpointForTest } from '@/utils/useBreakpoint'
import { elementGlobal, installViewport } from '@/test/dom'

// PG-24：结果文字加标签（DENIED 用 danger）；参数以文本 JSON 显示（已脱敏），移动端卡片可折叠
const rows = [
  {
    id: 7,
    userId: 3,
    role: 'PLATFORM_ADMIN',
    module: 'BAG',
    action: 'BATCH_CREATE',
    target: '',
    httpMethod: 'POST',
    requestUri: '/api/v1/bags/batch',
    paramsMasked: '{"count":5,"password":"***"}',
    result: 'DENIED',
    errorCode: 2001,
    ip: '127.0.0.1',
    costMs: 12,
    createdAt: '2026-11-02 10:00:00',
  },
  {
    id: 8,
    userId: null,
    role: null,
    module: 'AUTH',
    action: 'LOGIN',
    target: '',
    httpMethod: 'POST',
    requestUri: '/api/v1/auth/login',
    paramsMasked: '',
    result: 'SUCCESS',
    errorCode: null,
    ip: null,
    costMs: null,
    createdAt: '2026-11-02 10:01:00',
  },
]

async function mountAt(width) {
  __resetBreakpointForTest()
  installViewport(width)
  const wrapper = mount(AuditLogTable, { props: { rows }, global: elementGlobal })
  await flushPromises()
  return wrapper
}

describe('AuditLogTable', () => {
  beforeEach(() => {
    __resetBreakpointForTest()
  })

  it('桌面档：表头齐全，结果用文字与标签，错误码与耗时缺省显示占位', async () => {
    const wrapper = await mountAt(1440)
    const headers = wrapper.findAll('th').map((th) => th.text())
    expect(headers).toEqual(expect.arrayContaining(['时间', '操作人', '角色', '模块', '动作', '结果', '错误码', 'IP', '耗时']))
    expect(wrapper.find('[data-result="DENIED"]').text()).toBe('已拒绝')
    expect(wrapper.find('[data-result="SUCCESS"]').text()).toBe('成功')
    expect(wrapper.text()).toContain('用户 3')
    expect(wrapper.text()).toContain('2001')
    expect(wrapper.text()).toContain('12 ms')
    expect(wrapper.text()).toContain('—')
  })

  it('桌面档：展开行后以 pre 文本显示脱敏参数', async () => {
    const wrapper = await mountAt(1440)
    const expandButton = wrapper.find('.el-table__expand-icon')
    expect(expandButton.exists()).toBe(true)
    await expandButton.trigger('click')
    await flushPromises()
    const pre = wrapper.find('[data-testid="audit-params"]')
    expect(pre.exists()).toBe(true)
    expect(pre.text()).toContain('"count": 5')
    expect(pre.text()).toContain('"password": "***"')
  })

  it('手机档：转为卡片，参数默认折叠，点击后显示', async () => {
    const wrapper = await mountAt(390)
    expect(wrapper.find('.el-table').exists()).toBe(false)
    const cards = wrapper.findAll('[data-testid="audit-card"]')
    expect(cards).toHaveLength(2)
    expect(cards[0].find('pre').exists()).toBe(false)
    await cards[0].find('button').trigger('click')
    expect(cards[0].find('pre').text()).toContain('"count": 5')
  })

  it('无数据时手机档给出空态', async () => {
    __resetBreakpointForTest()
    installViewport(390)
    const wrapper = mount(AuditLogTable, { props: { rows: [] }, global: elementGlobal })
    await flushPromises()
    expect(wrapper.text()).toContain('没有符合条件的审计记录')
  })
})
