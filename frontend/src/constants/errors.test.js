import { describe, expect, it } from 'vitest'
import { ERROR_TEXT, errorText, FALLBACK_TEXT, NETWORK_TEXT } from '@/constants/errors'
import { readJava } from '@/test/backend'

// 基线第 7 章 25 个码（含 0）
const BASELINE_CODES = [
  0, 1001, 1002, 1003, 1004, 1005, 1006, 2001, 2002, 3001, 3002, 3003,
  4001, 4002, 4003, 4004, 4005, 4006, 4007, 4008, 4009, 4010, 4011, 5000, 5001,
]

// UT-FE：错误码文案（基线 7）
describe('错误码文案', () => {
  it('25 个码齐全且与基线一致（含 0）', () => {
    expect(Object.keys(ERROR_TEXT).map(Number).sort((a, b) => a - b)).toEqual(BASELINE_CODES)
  })

  it('与后端 ErrorCode 枚举的码值一致', () => {
    const src = readJava('common/ErrorCode.java')
    const backend = [...src.matchAll(/\b[A-Z][A-Z_]*\((\d+),\s*HttpStatus/g)].map((m) => Number(m[1]))
    expect(backend.sort((a, b) => a - b)).toEqual(BASELINE_CODES)
  })

  it('每条文案非空且不含英文字母（NFR-USE-04）', () => {
    for (const text of Object.values(ERROR_TEXT)) {
      expect(text.length).toBeGreaterThan(0)
      expect(text).not.toMatch(/[A-Za-z]/)
    }
  })

  it('4004 使用面向用户的中文文案', () => {
    expect(ERROR_TEXT[4004]).toBe('在持袋数已达上限，请先归还后再取袋')
  })
})

describe('errorText 分支', () => {
  it('有后端中文 message 时优先使用它', () => {
    expect(errorText(4004, '该用户在持袋数已达上限')).toBe('该用户在持袋数已达上限')
  })

  it('后端 message 为英文时查表（不展示英文报文）', () => {
    expect(errorText(3001, 'must not be null')).toBe('提交的信息有误，请检查后重试')
  })

  it('无 message 时查表', () => {
    expect(errorText(4004)).toBe('在持袋数已达上限，请先归还后再取袋')
  })

  it('查不到的码给兜底文案', () => {
    expect(errorText(9999, undefined)).toBe(FALLBACK_TEXT)
    expect(errorText(502, 'Bad Gateway')).toBe(FALLBACK_TEXT)
  })

  it('无响应（code -1）给网络异常文案，即使有英文 message', () => {
    expect(errorText(-1, 'Network Error')).toBe(NETWORK_TEXT)
    expect(NETWORK_TEXT).toBe('网络异常，请检查网络后重试')
  })
})
