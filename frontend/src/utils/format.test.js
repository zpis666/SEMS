import { describe, expect, it } from 'vitest'
import { daysSince, formatDate, formatDateTime, formatPercent, fromNow } from '@/utils/format'

const NOW = new Date(2026, 10, 1, 10, 0, 0).getTime() // 2026-11-01 10:00:00（本地时间）

describe('format', () => {
  it('formatDateTime 解析后端 LocalDateTime 字符串（有无 T 均可）', () => {
    expect(formatDateTime('2026-11-01T09:05:03')).toBe('2026-11-01 09:05:03')
    expect(formatDateTime('2026-11-01 09:05:03')).toBe('2026-11-01 09:05:03')
  })

  it('空值与非法值显示占位符', () => {
    expect(formatDateTime(null)).toBe('—')
    expect(formatDateTime('not-a-date')).toBe('—')
    expect(formatDate(undefined)).toBe('—')
  })

  it('formatDate 只输出日期', () => {
    expect(formatDate('2026-11-01T09:05:03')).toBe('2026-11-01')
  })

  it('fromNow 输出相对时间，超过 30 天显示日期', () => {
    expect(fromNow('2026-11-01T09:59:40', NOW)).toBe('刚刚')
    expect(fromNow('2026-11-01T09:30:00', NOW)).toBe('30 分钟前')
    expect(fromNow('2026-11-01T07:00:00', NOW)).toBe('3 小时前')
    expect(fromNow('2026-10-29T10:00:00', NOW)).toBe('3 天前')
    expect(fromNow('2026-09-01T10:00:00', NOW)).toBe('2026-09-01')
  })

  it('daysSince 向下取整，未来时间按 0', () => {
    expect(daysSince('2026-10-25T10:00:00', NOW)).toBe(7)
    expect(daysSince('2026-11-02T10:00:00', NOW)).toBe(0)
    expect(daysSince(null, NOW)).toBeNull()
  })

  it('formatPercent 输入为比值', () => {
    expect(formatPercent(0.35)).toBe('35.0%')
    expect(formatPercent(0.5, 0)).toBe('50%')
    expect(formatPercent(Number.NaN)).toBe('—')
  })
})
