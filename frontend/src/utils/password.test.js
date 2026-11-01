import { describe, expect, it } from 'vitest'
import { isStrongPassword, passwordRules } from '@/utils/password'

// C-18：8~32 位，至少含字母和数字，不含空白
describe('密码规则（C-18）', () => {
  it('合规密码通过，边界 8 位与 32 位通过，7 位与 33 位不通过', () => {
    expect(isStrongPassword('abcdef12')).toBe(true)
    expect(isStrongPassword('a1'.repeat(16))).toBe(true)
    expect(isStrongPassword('abcde12')).toBe(false)
    expect(isStrongPassword('a1'.repeat(16) + 'x')).toBe(false)
  })

  it('缺字母、缺数字、含空白均不通过', () => {
    expect(isStrongPassword('12345678')).toBe(false)
    expect(isStrongPassword('abcdefgh')).toBe(false)
    expect(isStrongPassword('abcd 1234')).toBe(false)
    expect(isStrongPassword('')).toBe(false)
    expect(isStrongPassword(undefined)).toBe(false)
  })

  it('passwordRules 逐条给出满足情况，空值全部不满足', () => {
    const ok = passwordRules('abc12345')
    expect(ok.every((rule) => rule.ok)).toBe(true)

    const onlyLetters = passwordRules('abcdefgh')
    expect(onlyLetters.find((rule) => rule.key === 'digit').ok).toBe(false)
    expect(onlyLetters.find((rule) => rule.key === 'letter').ok).toBe(true)

    const empty = passwordRules('')
    expect(empty.every((rule) => !rule.ok)).toBe(true)
  })
})
