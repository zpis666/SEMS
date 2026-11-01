import { describe, expect, it } from 'vitest'
import { BAG_STATUS, bagStatusOptions, ORDER_STATUS, orderStatusOptions, OVERDUE_TAG } from '@/constants/status'
import { javaEnumConstants, javaStringConstants, readJava } from '@/test/backend'

const BASELINE_BAG = ['PENDING_IN', 'IDLE', 'DELIVERING', 'RECYCLING', 'TRANSFERRING', 'REPAIRING', 'SCRAPPED', 'LOST']
const BASELINE_ORDER = ['PENDING_USE', 'IN_USE', 'RETURNING', 'FINISHED', 'CANCELLED', 'LOST']
const TAG_TYPES = ['primary', 'success', 'info', 'warning', 'danger']

// UT-FE：状态常量（基线 4.1、4.2；SDS 10.5 要求与后端枚举一致）
describe('status 常量', () => {
  it('袋状态 8 个编码与基线一致', () => {
    expect(Object.keys(BAG_STATUS).sort()).toEqual([...BASELINE_BAG].sort())
  })

  it('订单状态 6 个编码与基线一致', () => {
    expect(Object.keys(ORDER_STATUS).sort()).toEqual([...BASELINE_ORDER].sort())
  })

  it('袋状态键集合与后端 BagStatus 枚举一致', () => {
    const backend = javaEnumConstants(readJava('statemachine/BagStatus.java'), 'BagStatus')
    expect(Object.keys(BAG_STATUS).sort()).toEqual([...backend].sort())
  })

  it('订单状态键集合与后端 OrderStatus 常量一致', () => {
    const backend = javaStringConstants(readJava('module/order/rules/OrderStatus.java'))
    expect(Object.keys(ORDER_STATUS).sort()).toEqual([...backend].sort())
  })

  it('每项都有中文名、合法标签类型与图标组件', () => {
    for (const item of [...Object.values(BAG_STATUS), ...Object.values(ORDER_STATUS), OVERDUE_TAG]) {
      expect(typeof item.label).toBe('string')
      expect(item.label.length).toBeGreaterThan(0)
      expect(TAG_TYPES).toContain(item.type)
      expect(['object', 'function']).toContain(typeof item.icon)
    }
  })

  it('基线中文名（袋 8 个、订单 6 个）', () => {
    expect(BAG_STATUS.RECYCLING.label).toBe('回收消毒中')
    expect(BAG_STATUS.TRANSFERRING.label).toBe('调拨在途')
    expect(ORDER_STATUS.RETURNING.label).toBe('回收在途')
    expect(ORDER_STATUS.PENDING_USE.label).toBe('待启用')
  })

  it('筛选选项为 [{value,label}] 且数量齐全', () => {
    expect(bagStatusOptions).toHaveLength(8)
    expect(orderStatusOptions).toHaveLength(6)
    expect(bagStatusOptions[0]).toEqual({ value: 'PENDING_IN', label: '待入库' })
  })
})
