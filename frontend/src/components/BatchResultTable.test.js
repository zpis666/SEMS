import { beforeEach, describe, expect, it } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import BatchResultTable from '@/components/BatchResultTable.vue'
import { __resetBreakpointForTest } from '@/utils/useBreakpoint'
import { elementGlobal, installViewport } from '@/test/dom'
import { makeBagCode } from '@/test/bagCode'

// UI-07 / NFR-USE-07：顶部三数字；失败行浅红底 + 中文原因；"仅保留失败项"回填清单
const OK = makeBagCode('L', '2609', '00001')
const FAIL_STATE = makeBagCode('M', '2609', '00002')
const FAIL_NOT_FOUND = makeBagCode('S', '2609', '00003')

const result = {
  total: 3,
  success: 1,
  failed: 2,
  items: [
    { bagCode: OK, success: true, code: 0, message: 'success' },
    { bagCode: FAIL_STATE, success: false, code: 4001, message: 'bag status not allowed' },
    { bagCode: FAIL_NOT_FOUND, success: false, code: 3002, message: null },
  ],
}

async function mountResult(width, props = { result }) {
  __resetBreakpointForTest()
  installViewport(width)
  const wrapper = mount(BatchResultTable, {
    props,
    global: elementGlobal,
  })
  await flushPromises()
  return wrapper
}

describe('BatchResultTable', () => {
  beforeEach(() => {
    __resetBreakpointForTest()
  })

  it('顶部显示 共 / 成功 / 失败 三个数字', async () => {
    const wrapper = await mountResult(1440)
    const cells = wrapper.findAll('.sems-batch-result__cell strong').map((node) => node.text())
    expect(cells).toEqual(['3', '1', '2'])
  })

  it('失败行带浅红底类名，原因按错误码译为中文（不展示英文原文）', async () => {
    const wrapper = await mountResult(1440)
    const failedRows = wrapper.findAll('tr.sems-batch-row-failed')
    expect(failedRows).toHaveLength(2)
    const text = wrapper.text()
    expect(text).toContain('当前袋状态不允许该操作，请刷新后查看')
    expect(text).toContain('数据不存在或已被删除')
    expect(text).not.toContain('bag status not allowed')
  })

  it('"仅保留失败项"emit 全部失败袋码', async () => {
    const wrapper = await mountResult(1440)
    const button = wrapper.findAll('button').find((b) => b.text().includes('仅保留失败项'))
    expect(button.text()).toContain('2 只')
    await button.trigger('click')
    expect(wrapper.emitted('retain-failed')).toEqual([[[FAIL_STATE, FAIL_NOT_FOUND]]])
  })

  it('全部成功时不显示"仅保留失败项"', async () => {
    const wrapper = await mountResult(1440, {
      result: { total: 1, success: 1, failed: 0, items: [{ bagCode: OK, success: true, code: 0 }] },
    })
    expect(wrapper.findAll('button').some((b) => b.text().includes('仅保留失败项'))).toBe(false)
  })

  it('手机档转为卡片，失败卡片同样带浅红底类名', async () => {
    const wrapper = await mountResult(390)
    expect(wrapper.find('.el-table').exists()).toBe(false)
    const cards = wrapper.findAll('[data-testid="responsive-card"]')
    expect(cards).toHaveLength(3)
    expect(cards[0].classes()).not.toContain('sems-batch-row-failed')
    expect(cards[1].classes()).toContain('sems-batch-row-failed')
    expect(cards[1].text()).toContain('当前袋状态不允许该操作，请刷新后查看')
  })
})
