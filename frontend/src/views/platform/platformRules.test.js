import { describe, expect, it } from 'vitest'
import { makeBagCode } from '@/test/bagCode'
import {
  ALLOCATION_LOST_HOURS,
  allocationLostWait,
  canCancelAllocation,
  canMarkAllocationLost,
  formatLocalDateTime,
  isBelowWarning,
  isHoldingOrder,
  lostConfirmWait,
  parseBagCodeList,
  prettyParams,
  rangeToQuery,
  shippedItems,
} from '@/views/platform/platformRules'

const DAY = 24 * 60 * 60 * 1000
const HOUR = 60 * 60 * 1000
// 固定"现在"为本地 2026-11-02 12:00:00，避免依赖运行时刻
const NOW = new Date(2026, 10, 2, 12, 0, 0).getTime()
const localIso = (ms) => {
  const d = new Date(ms)
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

describe('C-04 可确认遗失（取袋满 14 天）', () => {
  it('取袋未满 14 天：不可确认，剩余天数向上取整', () => {
    // 取袋 3 天前 → 还需 11 天
    expect(lostConfirmWait(localIso(NOW - 3 * DAY), NOW)).toEqual({ ready: false, days: 11 })
    // 取袋 13.5 天前 → 还需不足 1 天，仍提示 1 天
    expect(lostConfirmWait(localIso(NOW - 13.5 * DAY), NOW)).toEqual({ ready: false, days: 1 })
  })

  it('取袋满 14 天（含恰好 14 天）即可确认', () => {
    expect(lostConfirmWait(localIso(NOW - 14 * DAY), NOW)).toEqual({ ready: true, days: 0 })
    expect(lostConfirmWait(localIso(NOW - 30 * DAY), NOW)).toEqual({ ready: true, days: 0 })
  })

  it('取袋时间缺失时保守地视为不可确认', () => {
    expect(lostConfirmWait(null, NOW).ready).toBe(false)
  })
})

describe('C-05 可确认在途遗失（出库满 72 小时）', () => {
  it('常量与基线一致', () => {
    expect(ALLOCATION_LOST_HOURS).toBe(72)
  })

  it('出库未满 72 小时：不可确认，剩余小时数向上取整', () => {
    expect(allocationLostWait(localIso(NOW - 10 * HOUR), NOW)).toEqual({ ready: false, hours: 62 })
    expect(allocationLostWait(localIso(NOW - 71.2 * HOUR), NOW)).toEqual({ ready: false, hours: 1 })
  })

  it('出库满 72 小时即可确认', () => {
    expect(allocationLostWait(localIso(NOW - 72 * HOUR), NOW)).toEqual({ ready: true, hours: 0 })
  })
})

describe('在持订单与调拨动作', () => {
  it('在持订单为 PENDING_USE / IN_USE / RETURNING（基线 4.2）', () => {
    expect(['PENDING_USE', 'IN_USE', 'RETURNING'].every(isHoldingOrder)).toBe(true)
    expect(['FINISHED', 'CANCELLED', 'LOST'].some(isHoldingOrder)).toBe(false)
  })

  it('取消调拨单：仅 CREATED 且无出库明细', () => {
    expect(canCancelAllocation({ status: 'CREATED', shippedCount: 0 })).toBe(true)
    expect(canCancelAllocation({ status: 'CREATED' })).toBe(true)
    expect(canCancelAllocation({ status: 'CREATED', shippedCount: 1 })).toBe(false)
    expect(canCancelAllocation({ status: 'IN_TRANSIT', shippedCount: 0 })).toBe(false)
  })

  it('在途遗失入口仅对在途调拨单开放', () => {
    expect(canMarkAllocationLost({ status: 'IN_TRANSIT' })).toBe(true)
    expect(canMarkAllocationLost({ status: 'CREATED' })).toBe(false)
    expect(canMarkAllocationLost({ status: 'COMPLETED' })).toBe(false)
  })

  it('只取出库状态的明细作为在途候选', () => {
    const items = [
      { bagCode: 'A', status: 'SHIPPED' },
      { bagCode: 'B', status: 'RECEIVED' },
      { bagCode: 'C', status: 'LOST' },
    ]
    expect(shippedItems(items).map((i) => i.bagCode)).toEqual(['A'])
    expect(shippedItems(undefined)).toEqual([])
  })
})

describe('低库存判断', () => {
  it('可用库存低于阈值为预警，等于阈值不预警', () => {
    expect(isBelowWarning({ available: 2, warnThreshold: 3 })).toBe(true)
    expect(isBelowWarning({ available: 3, warnThreshold: 3 })).toBe(false)
    expect(isBelowWarning({ available: 0, warnThreshold: 0 })).toBe(false)
  })
})

describe('粘贴袋码清单解析', () => {
  const A = makeBagCode('L', '2609', '00001')
  const B = makeBagCode('M', '2609', '00002')

  it('按空白、逗号、分号切分，规范化并去重', () => {
    const text = `${A.toLowerCase()}, ${B}\n${A}；${B}`
    expect(parseBagCodeList(text)).toEqual({ codes: [A, B], invalid: [] })
  })

  it('格式或校验位不对的单列为 invalid，不进入 codes', () => {
    const bad = `SJB-L-2609-00001-${A.slice(-1) === '0' ? '1' : '0'}`
    const result = parseBagCodeList(`${A} ${bad} not-a-code`)
    expect(result.codes).toEqual([A])
    expect(result.invalid).toEqual([bad, 'NOT-A-CODE'])
  })

  it('二维码 URL 中的袋码可直接粘贴', () => {
    expect(parseBagCodeList(`https://sems.example/m/bag/${A}`).codes).toEqual([A])
  })

  it('空输入得到空结果', () => {
    expect(parseBagCodeList('  ')).toEqual({ codes: [], invalid: [] })
    expect(parseBagCodeList(null)).toEqual({ codes: [], invalid: [] })
  })
})

describe('日期范围参数', () => {
  it('订单查询用 ISO 分隔符 T，审计查询用空格（api/audit.js 约定）', () => {
    const begin = new Date(2026, 10, 1, 9, 5, 0)
    const end = new Date(2026, 10, 2, 18, 30, 15)
    expect(rangeToQuery([begin, end], 'T')).toEqual({
      beginTime: '2026-11-01T09:05:00',
      endTime: '2026-11-02T18:30:15',
    })
    expect(rangeToQuery([begin, end], ' ').beginTime).toBe('2026-11-01 09:05:00')
  })

  it('缺省的一端不传，空值返回 undefined', () => {
    expect(rangeToQuery(null)).toEqual({ beginTime: undefined, endTime: undefined })
    expect(formatLocalDateTime('')).toBeUndefined()
  })
})

describe('审计参数展示', () => {
  it('合法 JSON 缩进显示，非法文本原样显示，空值给出占位', () => {
    expect(prettyParams('{"a":1}')).toBe('{\n  "a": 1\n}')
    expect(prettyParams('not json')).toBe('not json')
    expect(prettyParams('')).toBe('（无参数）')
  })
})
