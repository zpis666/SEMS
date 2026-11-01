import { describe, expect, it } from 'vitest'
import {
  awaitingReceive,
  extraReason,
  failedCodesOf,
  hasUseLimit,
  openForDispatch,
  parseCodesQuery,
  rangeParams,
  recyclableExtraCodes,
  remainingPlan,
  stockDirectionType,
  toApiDateTime,
  uniqueCodes,
} from '@/views/station/helpers'
import { makeBagCode } from '@/test/bagCode'

// 站点端纯函数（FR-M3-08、FR-M3-10~FR-M3-12、FR-M3-14、UC-S-05/06、SDS 5.3.4）
const A = makeBagCode('L', '2609', '00001')
const B = makeBagCode('M', '2609', '00002')
const C = makeBagCode('S', '2609', '00003')

describe('调拨单筛选', () => {
  const ST1 = 1
  const ST2 = 2
  const orders = [
    { id: 1, fromStationId: ST1, toStationId: ST2, status: 'CREATED', dispatchFinished: false },
    { id: 2, fromStationId: ST1, toStationId: ST2, status: 'IN_TRANSIT', dispatchFinished: true },
    { id: 3, fromStationId: ST1, toStationId: ST2, status: 'IN_TRANSIT', dispatchFinished: false },
    { id: 4, fromStationId: ST2, toStationId: ST1, status: 'IN_TRANSIT', dispatchFinished: false },
    { id: 5, fromStationId: ST1, toStationId: ST2, status: 'CANCELLED', dispatchFinished: false },
    { id: 6, fromStationId: ST1, toStationId: ST2, status: 'COMPLETED', dispatchFinished: true },
  ]

  it('出库只列本站为源站、未取消未完成且未点出库完成的单据（T14 前置）', () => {
    expect(openForDispatch(orders, ST1).map((o) => o.id)).toEqual([1, 3])
  })

  it('核收只列本站为目标站且在途的单据（T15）', () => {
    expect(awaitingReceive(orders, ST1).map((o) => o.id)).toEqual([4])
    expect(awaitingReceive(orders, ST2).map((o) => o.id)).toEqual([2, 3])
  })

  it('空列表与缺字段不报错', () => {
    expect(openForDispatch(undefined, ST1)).toEqual([])
    expect(awaitingReceive(null, ST1)).toEqual([])
  })

  it('剩余可出库数 = 计划 - 已出库，不为负', () => {
    expect(remainingPlan({ plannedCount: 5, shippedCount: 2 })).toBe(3)
    expect(remainingPlan({ plannedCount: 2, shippedCount: 3 })).toBe(0)
    expect(remainingPlan({ plannedCount: 4 })).toBe(4)
    expect(remainingPlan(null)).toBe(0)
  })
})

describe('袋码查询参数（工作台带入回收清单）', () => {
  it('去空白、转大写、保序去重，合法袋码进入清单', () => {
    const parsed = parseCodesQuery(` ${A.toLowerCase()} , ${B},${A}`)
    expect(parsed.codes).toEqual([A, B])
    expect(parsed.invalid).toEqual([])
    expect(parsed.truncated).toBe(false)
  })

  it('校验位错误的袋码单独列出，不加入清单', () => {
    // 在合法袋码末位换一个校验字符，必然不合法
    const good = makeBagCode('L', '2609', '00009')
    const bad = good.slice(0, -1) + (good.slice(-1) === '0' ? '1' : '0')
    const parsed = parseCodesQuery(`${A},${bad}`)
    expect(parsed.codes).toEqual([A])
    expect(parsed.invalid).toEqual([bad])
  })

  it('从二维码链接中取出袋码', () => {
    const parsed = parseCodesQuery(`https://sems.example/m/bag/${B}`)
    expect(parsed.codes).toEqual([B])
  })

  it('超过上限截断并标记 truncated', () => {
    const parsed = parseCodesQuery(`${A},${B},${C}`, 2)
    expect(parsed.codes).toEqual([A, B])
    expect(parsed.truncated).toBe(true)
  })

  it('空参数返回空清单', () => {
    expect(parseCodesQuery(undefined)).toEqual({ codes: [], invalid: [], truncated: false })
    expect(parseCodesQuery('')).toEqual({ codes: [], invalid: [], truncated: false })
  })

  it('数组形式（重复 query）同样解析', () => {
    expect(parseCodesQuery([A, B]).codes).toEqual([A, B])
  })
})

describe('时间参数转换（后端 LocalDateTime 要求 ISO 形式）', () => {
  it('日期选择器输出的空格换成 T', () => {
    expect(toApiDateTime('2026-11-01 09:30:00')).toBe('2026-11-01T09:30:00')
  })

  it('空值不传参数', () => {
    expect(toApiDateTime('')).toBeUndefined()
    expect(toApiDateTime(null)).toBeUndefined()
  })

  it('时间范围只传有值的一端', () => {
    expect(rangeParams(['2026-11-01 00:00:00', '2026-11-02 23:59:59'])).toEqual({
      beginTime: '2026-11-01T00:00:00',
      endTime: '2026-11-02T23:59:59',
    })
    expect(rangeParams([null, '2026-11-02 00:00:00'])).toEqual({ endTime: '2026-11-02T00:00:00' })
    expect(rangeParams(null)).toEqual({})
  })
})

describe('盘点差异与回收入口（SDS 5.3.4）', () => {
  const STATION = 1
  const diff = {
    missing: [{ bagCode: A }],
    extra: [
      { bagCode: B, status: 'DELIVERING', stationId: STATION },
      { bagCode: C, status: 'LOST', stationId: 2 },
      { bagCode: 'SJB-X-0000-00000-0', status: 'NOT_FOUND', stationId: null },
      { bagCode: 'SJB-Y-0000-00000-0', status: 'IDLE', stationId: 2 },
    ],
  }

  it('盘盈中配送中或丢失的袋可走回收确认，其余线下处理', () => {
    expect(recyclableExtraCodes(diff)).toEqual([B, C])
  })

  it('无差异结构时返回空数组', () => {
    expect(recyclableExtraCodes(undefined)).toEqual([])
    expect(recyclableExtraCodes({})).toEqual([])
  })

  it('盘盈原因按库中无袋 / 他站袋 / 本站非空闲袋分类', () => {
    expect(extraReason({ status: 'NOT_FOUND', stationId: null }, STATION)).toBe('库中不存在该袋码')
    expect(extraReason({ status: 'LOST', stationId: 2 }, STATION)).toBe('他站袋（所属站点 2）')
    expect(extraReason({ status: 'DELIVERING', stationId: STATION }, STATION)).toBe('本站袋状态为配送中，非空闲')
  })
})

describe('批量结果辅助', () => {
  const result = {
    total: 3,
    success: 1,
    failed: 2,
    items: [
      { bagCode: A, success: true, code: 0, message: 'success' },
      { bagCode: B, success: false, code: 4001, message: '袋状态不允许该操作' },
      { bagCode: C, success: false, code: 4006, message: '复用次数已达上限' },
    ],
  }

  it('失败袋码按原顺序取出，用于仅保留失败项', () => {
    expect(failedCodesOf(result)).toEqual([B, C])
    expect(failedCodesOf(null)).toEqual([])
  })

  it('消毒结果中出现 4006 时提示须报废', () => {
    expect(hasUseLimit(result)).toBe(true)
    expect(hasUseLimit({ items: [{ code: 4001 }] })).toBe(false)
  })

  it('去重保持首次出现顺序', () => {
    expect(uniqueCodes([B, A, B])).toEqual([B, A])
  })
})

describe('出入库方向标签', () => {
  it('入为成功色、出为警示色，其余中性', () => {
    expect(stockDirectionType('IN')).toBe('success')
    expect(stockDirectionType('OUT')).toBe('warning')
    expect(stockDirectionType('NONE')).toBe('info')
    expect(stockDirectionType(undefined)).toBe('info')
  })
})
