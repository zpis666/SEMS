import { describe, expect, it } from 'vitest'
import { checkChar, isValidBagCode, normalizeBagCode } from '@/utils/bagCode'

// UT-FE：袋码校验位（基线 10.1 测试向量已用脚本验证）
describe('bagCode 校验位', () => {
  it.each(['SJB-L-2609-00001-5', 'SJB-M-2609-00002-G', 'SJB-S-2611-00123-N', 'SJB-L-2612-99999-E'])(
    '基线向量 %s 为合法袋码',
    (code) => {
      expect(isValidBagCode(code)).toBe(true)
    },
  )

  it('码体加权和与基线一致（L260900001 → sum 98 → 5）', () => {
    expect(checkChar('L260900001')).toBe('5')
  })

  it('格式错误为假', () => {
    expect(isValidBagCode('SJB-X-2609-00001-5')).toBe(false) // 规格非 S/M/L
    expect(isValidBagCode('SJB-L-2609-0001-5')).toBe(false) // 流水不足 5 位
    expect(isValidBagCode('XJB-L-2609-00001-5')).toBe(false) // 前缀错误
    expect(isValidBagCode('')).toBe(false)
    expect(isValidBagCode(null)).toBe(false)
    expect(isValidBagCode(undefined)).toBe(false)
  })

  it('校验位错误为假', () => {
    expect(isValidBagCode('SJB-L-2609-00001-4')).toBe(false)
    expect(isValidBagCode('SJB-M-2609-00002-H')).toBe(false)
  })

  it('小写不是合法袋码，normalize 后为真', () => {
    expect(isValidBagCode('sjb-l-2609-00001-5')).toBe(false)
    expect(isValidBagCode(normalizeBagCode('sjb-l-2609-00001-5'))).toBe(true)
  })

  it.each(['I', 'O', 'S', 'Y', 'Z'])('校验位取易混字符 %s 为假', (ch) => {
    expect(isValidBagCode(`SJB-L-2609-00001-${ch}`)).toBe(false)
  })
})

describe('normalizeBagCode', () => {
  it('去空白并转大写', () => {
    expect(normalizeBagCode('  sjb-l-2609-00001-5 ')).toBe('SJB-L-2609-00001-5')
  })

  it('从二维码 URL（…/m/bag/{bagCode}）中提取袋码', () => {
    expect(normalizeBagCode('https://sems.example.com/m/bag/SJB-L-2609-00001-5')).toBe('SJB-L-2609-00001-5')
    expect(normalizeBagCode('https://sems.example.com/m/bag/sjb-l-2609-00001-5?from=qr')).toBe('SJB-L-2609-00001-5')
  })

  it('非字符串输入返回空串', () => {
    expect(normalizeBagCode(null)).toBe('')
    expect(normalizeBagCode(123)).toBe('')
  })
})
