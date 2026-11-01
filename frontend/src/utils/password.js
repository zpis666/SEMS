import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH, PASSWORD_PATTERN } from '@/constants/limits'

// C-18 密码规则（与后端 @ValidPassword 一致）：8~32 位，至少含字母和数字，不含空白。
// 前端实时提示用，最终以后端校验为准。

export function isStrongPassword(value) {
  return typeof value === 'string' && PASSWORD_PATTERN.test(value)
}

// 逐条规则的满足情况，供 PasswordHint 展示；空值时各项均为 false
export function passwordRules(value) {
  const text = typeof value === 'string' ? value : ''
  return [
    {
      key: 'length',
      label: `${PASSWORD_MIN_LENGTH}~${PASSWORD_MAX_LENGTH} 位`,
      ok: text.length >= PASSWORD_MIN_LENGTH && text.length <= PASSWORD_MAX_LENGTH,
    },
    { key: 'letter', label: '包含字母', ok: /[A-Za-z]/.test(text) },
    { key: 'digit', label: '包含数字', ok: /\d/.test(text) },
    { key: 'space', label: '不含空格', ok: text.length > 0 && !/\s/.test(text) },
  ]
}
