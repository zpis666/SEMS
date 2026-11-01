import { describe, expect, it } from 'vitest'
import {
  ALLOCATION_ITEM_STATUS,
  ALLOCATION_STATUS,
  AUDIT_RESULT,
  BAG_EVENT,
  BAG_SPEC,
  DISINFECT_METHOD,
  DISINFECT_RESULT,
  EXPRESS_COMPANY,
  MAINTENANCE_RESULT,
  MAINTENANCE_STATUS,
  MAINTENANCE_TYPE,
  ORDER_TYPE,
  ROLE,
  STATION_STATUS,
  STOCK_DIRECTION,
  USER_STATUS,
  enumLabel,
  enumOptions,
} from '@/constants/enums'
import { javaEnumConstants, quotedValues, readJava, readV1Sql, sqlCheckValues } from '@/test/backend'

const keys = (map) => Object.keys(map).sort()
const sorted = (list) => [...list].sort()

// UT-FE：业务枚举与后端源码/CHECK 约束逐项核对（任务书 F1A 第 2 节要求）
describe('enums 与后端一致', () => {
  it('ROLE 与 security/Role 枚举一致', () => {
    expect(keys(ROLE)).toEqual(sorted(javaEnumConstants(readJava('security/Role.java'), 'Role')))
  })

  it('DISINFECT_METHOD（C-16）与 DisinfectMethod 枚举一致', () => {
    const src = readJava('module/disinfect/dto/DisinfectMethod.java')
    expect(keys(DISINFECT_METHOD)).toEqual(sorted(javaEnumConstants(src, 'DisinfectMethod')))
  })

  it('DISINFECT_RESULT 与 DisinfectResult 枚举一致', () => {
    const src = readJava('module/disinfect/dto/DisinfectResult.java')
    expect(keys(DISINFECT_RESULT)).toEqual(sorted(javaEnumConstants(src, 'DisinfectResult')))
  })

  it('EXPRESS_COMPANY（C-15）与订单规则中的快递公司集合一致', () => {
    const src = readJava('module/order/rules/OrderTransitionRules.java')
    const inner = /EXPRESS_COMPANIES = Set\.of\(([^)]*)\)/.exec(src)[1]
    expect(keys(EXPRESS_COMPANY)).toEqual(sorted(quotedValues(inner)))
    expect(keys(EXPRESS_COMPANY)).toHaveLength(8)
  })

  it('ORDER_TYPE 与订单类型常量一致', () => {
    const src = readJava('module/order/rules/OrderStatus.java')
    expect(keys(ORDER_TYPE)).toEqual(sorted(['PICKUP', 'SEND']))
    expect(src).toContain('TYPE_PICKUP = "PICKUP"')
    expect(src).toContain('TYPE_SEND = "SEND"')
  })

  it('BAG_SPEC 为 S/M/L（与 V1 ck_bag_spec 一致）', () => {
    expect(keys(BAG_SPEC)).toEqual(sorted(['S', 'M', 'L']))
    expect(sorted(sqlCheckValues(readV1Sql(), 'ck_bag_spec'))).toEqual(sorted(['S', 'M', 'L']))
  })

  it('BAG_EVENT 与 BagEvent 枚举（16 个编码）一致', () => {
    const src = readJava('statemachine/BagEvent.java')
    expect(keys(BAG_EVENT)).toEqual(sorted(javaEnumConstants(src, 'BagEvent')))
    expect(keys(BAG_EVENT)).toHaveLength(16)
  })

  it('STOCK_DIRECTION 与 StockDirection 枚举一致', () => {
    const src = readJava('statemachine/StockDirection.java')
    expect(keys(STOCK_DIRECTION)).toEqual(sorted(javaEnumConstants(src, 'StockDirection')))
  })

  it('AUDIT_RESULT 与 AuditResult 枚举一致', () => {
    const src = readJava('audit/AuditResult.java')
    expect(keys(AUDIT_RESULT)).toEqual(sorted(javaEnumConstants(src, 'AuditResult')))
  })

  it('用户与站点状态与 V1 CHECK 一致', () => {
    const sql = readV1Sql()
    expect(keys(USER_STATUS)).toEqual(sorted(sqlCheckValues(sql, 'ck_sys_user_status')))
    expect(keys(STATION_STATUS)).toEqual(sorted(sqlCheckValues(sql, 'ck_station_status')))
  })

  it('调拨单与明细状态与 V1 CHECK 一致', () => {
    const sql = readV1Sql()
    expect(keys(ALLOCATION_STATUS)).toEqual(sorted(sqlCheckValues(sql, 'ck_allocation_status')))
    expect(keys(ALLOCATION_ITEM_STATUS)).toEqual(sorted(sqlCheckValues(sql, 'ck_allocation_detail_status')))
  })

  it('维修报废类型、状态、结果与 V1 CHECK 一致', () => {
    const sql = readV1Sql()
    expect(keys(MAINTENANCE_TYPE)).toEqual(sorted(sqlCheckValues(sql, 'ck_maint_type')))
    expect(keys(MAINTENANCE_STATUS)).toEqual(sorted(sqlCheckValues(sql, 'ck_maint_status')))
    expect(keys(MAINTENANCE_RESULT)).toEqual(sorted(sqlCheckValues(sql, 'ck_maint_result')))
  })
})

describe('enumLabel / enumOptions', () => {
  it('取中文名，未知编码原样返回', () => {
    expect(enumLabel(EXPRESS_COMPANY, 'SF')).toBe('顺丰')
    expect(enumLabel(EXPRESS_COMPANY, 'XX')).toBe('XX')
    expect(enumLabel(EXPRESS_COMPANY, null)).toBe('')
  })

  it('不会把原型链属性当作枚举（如 constructor）', () => {
    expect(enumLabel(ROLE, 'constructor')).toBe('constructor')
  })

  it('生成下拉选项', () => {
    expect(enumOptions(DISINFECT_METHOD)).toEqual([
      { value: 'UV', label: '紫外线' },
      { value: 'SPRAY', label: '消毒液喷洒' },
      { value: 'HEAT', label: '高温' },
    ])
  })
})
