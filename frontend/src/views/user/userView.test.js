import { describe, expect, it } from 'vitest'
import { maskPhone } from '@/utils/format'
import { sortByBorrowedAt, stationLabel, stationNameMap } from './userView'

describe('sortByBorrowedAt', () => {
  it('按取袋时间倒序，缺时间的排在最后且不改动原数组', () => {
    const list = [
      { orderNo: 'A', borrowedAt: '2026-11-01T09:00:00' },
      { orderNo: 'B', borrowedAt: null },
      { orderNo: 'C', borrowedAt: '2026-11-02T08:00:00' },
    ]
    const sorted = sortByBorrowedAt(list)
    expect(sorted.map((o) => o.orderNo)).toEqual(['C', 'A', 'B'])
    expect(list.map((o) => o.orderNo)).toEqual(['A', 'B', 'C'])
  })
})

// 手机号掩码的规则测试在公共层 utils/format 中引用，此处只确认用户端页面取到的是同一实现
describe('maskPhone（公共层 utils/format）', () => {
  it('11 位手机号保留前 3 后 4 位，格式不符时不回显原文', () => {
    expect(maskPhone('13900001234')).toBe('139****1234')
    expect(maskPhone('abc')).toBe('—')
    expect(maskPhone(undefined)).toBe('—')
  })
})

describe('站点名称映射', () => {
  it('按 id 取名称，查不到时显示编号', () => {
    const map = stationNameMap([{ id: 1, name: '东区站' }])
    expect(stationLabel(map, 1)).toBe('东区站')
    expect(stationLabel(map, 9)).toBe('站点 9')
    expect(stationLabel(map, null)).toBe('')
  })
})
