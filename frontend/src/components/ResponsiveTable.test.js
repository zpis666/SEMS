import { beforeEach, describe, expect, it } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import ResponsiveTable from '@/components/ResponsiveTable.vue'
import { __resetBreakpointForTest } from '@/utils/useBreakpoint'
import { elementGlobal, installViewport } from '@/test/dom'

// UI-02 / SDS 10.7：桌面用 el-table；手机档（< 768px）转卡片，primary 列作标题，操作插槽放卡片底部
const columns = [
  { prop: 'bagCode', label: '袋码', primary: true, minWidth: 180 },
  { prop: 'spec', label: '规格', width: 80 },
  { prop: 'status', label: '状态', slot: 'status' },
  { prop: 'internal', label: '内部字段', mobileHidden: true },
]

const data = [
  { id: 1, bagCode: 'SJB-L-2609-00001-5', spec: 'L', status: 'IDLE', internal: 'x' },
  { id: 2, bagCode: 'SJB-M-2609-00002-0', spec: 'M', status: 'DELIVERING', internal: 'y' },
]

const slots = {
  status: '<span class="custom-status">{{ row.status }}</span>',
  actions: '<button class="act" :data-id="row.id">详情</button>',
}

// el-table 的表头与单元格在下一轮渲染后才填充，挂载后需等待
async function mountTable(width, extra = {}) {
  __resetBreakpointForTest()
  installViewport(width)
  const wrapper = mount(ResponsiveTable, {
    props: { data, columns, rowKey: 'id', ...extra },
    slots,
    global: elementGlobal,
  })
  await flushPromises()
  return wrapper
}

describe('ResponsiveTable', () => {
  beforeEach(() => {
    __resetBreakpointForTest()
  })

  it('桌面档渲染 el-table，列标题与插槽内容齐全', async () => {
    const wrapper = await mountTable(1440)
    expect(wrapper.find('.el-table').exists()).toBe(true)
    expect(wrapper.find('.sems-responsive-table__cards').exists()).toBe(false)
    const headers = wrapper.findAll('th').map((th) => th.text())
    expect(headers).toEqual(expect.arrayContaining(['袋码', '规格', '状态', '内部字段', '操作']))
    expect(wrapper.findAll('.custom-status')).toHaveLength(2)
    expect(wrapper.findAll('.act')).toHaveLength(2)
  })

  it('平板档同样使用表格（只在手机档切换为卡片）', async () => {
    const wrapper = await mountTable(900)
    expect(wrapper.find('.el-table').exists()).toBe(true)
  })

  it('手机档转为卡片：primary 列作标题，mobileHidden 字段不显示，操作插槽在卡片底部', async () => {
    const wrapper = await mountTable(390)
    expect(wrapper.find('.el-table').exists()).toBe(false)
    const cards = wrapper.findAll('[data-testid="responsive-card"]')
    expect(cards).toHaveLength(2)

    const first = cards[0]
    expect(first.find('.sems-rcard__title').text()).toBe('SJB-L-2609-00001-5')
    const labels = first.findAll('dt').map((dt) => dt.text())
    expect(labels).toEqual(['规格', '状态'])
    expect(labels).not.toContain('内部字段')
    expect(first.find('.custom-status').text()).toBe('IDLE')
    expect(first.find('.sems-rcard__actions .act').attributes('data-id')).toBe('1')
  })

  it('rowClass 作用于卡片（批量结果的失败行依赖此能力）', async () => {
    const wrapper = await mountTable(390, { rowClass: (row) => (row.id === 2 ? 'is-marked' : '') })
    const cards = wrapper.findAll('[data-testid="responsive-card"]')
    expect(cards[0].classes()).not.toContain('is-marked')
    expect(cards[1].classes()).toContain('is-marked')
  })

  it('手机档空数据时显示空态文案', async () => {
    const wrapper = await mountTable(390, { data: [], emptyText: '这里没有袋' })
    expect(wrapper.text()).toContain('这里没有袋')
  })
})
