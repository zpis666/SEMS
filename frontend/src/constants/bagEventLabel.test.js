import { describe, expect, it } from 'vitest'
import { bagEventLabel } from '@/constants/enums'

// 基线 4.3：RECYCLE 对应 T06 与 T08，CONFIRM_LOST 对应 T16 与 T17，按前态区分文案
describe('bagEventLabel', () => {
  it('RECYCLE：LOST 前态为 T08 回收找回，其余为 T06 回收确认', () => {
    expect(bagEventLabel('RECYCLE', 'LOST')).toBe('回收找回')
    expect(bagEventLabel('RECYCLE', 'DELIVERING')).toBe('回收确认')
  })

  it('CONFIRM_LOST：TRANSFERRING 前态为 T17 确认在途遗失，其余为 T16 确认遗失', () => {
    expect(bagEventLabel('CONFIRM_LOST', 'TRANSFERRING')).toBe('确认在途遗失')
    expect(bagEventLabel('CONFIRM_LOST', 'DELIVERING')).toBe('确认遗失')
  })

  it('其他事件直接取 BAG_EVENT 中文名；未知编码原样返回', () => {
    expect(bagEventLabel('BORROW', 'IDLE')).toBe('扫码取袋')
    expect(bagEventLabel('UNKNOWN_EVENT', null)).toBe('UNKNOWN_EVENT')
    expect(bagEventLabel(null, null)).toBe('')
  })
})
