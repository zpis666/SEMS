// 展示数字的拆解与拼装（纯函数，便于单测）：形如 "1,284" / "13.0%" / "0.95" 的文本拆成
// 数值、小数位、千分位与单位，供 GSAP 在两个值之间补间；非纯数字（"—"、带文字）返回 null。

const NUMBER_RE = /^(\s*)([+-]?)(\d[\d,]*)(\.\d+)?(\s*%?)\s*$/

export function parseDisplayNumber(text) {
  if (typeof text !== 'string') return null
  const match = NUMBER_RE.exec(text)
  if (!match) return null
  const [, lead, sign, intPart, decPart, unit] = match
  return {
    value: Number(`${sign}${intPart.replace(/,/g, '')}${decPart ?? ''}`),
    // 小数部分形如 ".05"：位数 = 长度 - 1；没有小数部分时为 0
    decimals: decPart ? decPart.length - 1 : 0,
    // 原文带千分位才在补间中保留千分位
    grouped: intPart.includes(','),
    lead,
    unit,
  }
}

export function formatDisplayNumber(parsed, value) {
  const fixed = Math.abs(value).toFixed(parsed.decimals)
  const [intPart, decPart] = parsed.decimals > 0 ? fixed.split('.') : [fixed, '']
  const grouped = parsed.grouped ? intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : intPart
  return `${parsed.lead}${value < 0 ? '-' : ''}${grouped}${parsed.decimals > 0 ? `.${decPart}` : ''}${parsed.unit}`
}

// 两个展示值能否互相补间：都是数字，且小数位与单位一致（"13.0%" → "14.0%" 可以，"13" → "—" 不行）
export function canTweenNumbers(fromText, toText) {
  const from = parseDisplayNumber(fromText)
  const to = parseDisplayNumber(toText)
  if (!from || !to) return false
  return from.decimals === to.decimals && from.unit === to.unit
}
