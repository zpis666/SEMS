import { describe, expect, it } from 'vitest'
import { canTweenNumbers, formatDisplayNumber, parseDisplayNumber } from '@/utils/numberTween'

// 数字补间的纯计算部分（StatCard 用它在两个展示值之间过渡）
describe('parseDisplayNumber', () => {
  it('解析整数、小数、百分比与千分位', () => {
    expect(parseDisplayNumber('1284')).toMatchObject({ value: 1284, decimals: 0, grouped: false, unit: '' })
    expect(parseDisplayNumber('1,284')).toMatchObject({ value: 1284, decimals: 0, grouped: true })
    expect(parseDisplayNumber('13.0%')).toMatchObject({ value: 13, decimals: 1, unit: '%' })
    expect(parseDisplayNumber('0.42')).toMatchObject({ value: 0.42, decimals: 2 })
    expect(parseDisplayNumber('-3')).toMatchObject({ value: -3 })
  })

  it('非纯数字返回 null', () => {
    for (const text of ['—', '', '暂无', '12 只', 'abc', null, undefined, 12]) {
      expect(parseDisplayNumber(text), String(text)).toBeNull()
    }
  })
})

describe('formatDisplayNumber', () => {
  it('按解析结果的小数位、千分位与单位还原', () => {
    expect(formatDisplayNumber(parseDisplayNumber('1,284'), 1284)).toBe('1,284')
    expect(formatDisplayNumber(parseDisplayNumber('13.0%'), 13)).toBe('13.0%')
    expect(formatDisplayNumber(parseDisplayNumber('13.0%'), 13.04)).toBe('13.0%')
    expect(formatDisplayNumber(parseDisplayNumber('1284'), 999)).toBe('999')
    expect(formatDisplayNumber(parseDisplayNumber('0'), 0)).toBe('0')
    expect(formatDisplayNumber(parseDisplayNumber('-3'), -3)).toBe('-3')
  })

  it('原文不带千分位时不补千分位', () => {
    expect(formatDisplayNumber(parseDisplayNumber('1284'), 1500)).toBe('1500')
  })
})

describe('canTweenNumbers', () => {
  it('小数位与单位一致才允许补间', () => {
    expect(canTweenNumbers('12', '13')).toBe(true)
    expect(canTweenNumbers('12.0%', '13.0%')).toBe(true)
    expect(canTweenNumbers('12', '13.0%')).toBe(false)
    expect(canTweenNumbers('12%', '13.0%')).toBe(false)
  })

  it('任一侧不是数字则不补间', () => {
    expect(canTweenNumbers('—', '13')).toBe(false)
    expect(canTweenNumbers('13', '—')).toBe(false)
    expect(canTweenNumbers('', '13')).toBe(false)
  })
})
