// 袋码规则（基线 10.1，唯一定义）：SJB-{规格}-{yyMM}-{5位流水}-{校验位}
// 校验位：码体（规格+yyMM+流水，共 10 个字符）按位加权 sum = Σ i × value(cᵢ)，i 从 1 开始；
// 数字取本值，字母 A~Z 取 10~35；校验位 = ALPHABET31[sum mod 31]（去掉易混的 I、O、S、Y、Z）

const BAG_CODE_RE = /^SJB-([SML])-(\d{4})-(\d{5})-([0-9A-HJ-NP-RT-X])$/
const ALPHABET31 = '0123456789ABCDEFGHJKLMNPQRTUVWX'

export const BAG_CODE_PATTERN = BAG_CODE_RE

function charValue(ch) {
  const c = ch.charCodeAt(0)
  return c <= 57 ? c - 48 : c - 65 + 10 // '0'=48，'A'=65
}

// 由码体（不含前缀、分隔符与校验位）计算校验位
export function checkChar(body) {
  let sum = 0
  for (let i = 0; i < body.length; i++) {
    sum += (i + 1) * charValue(body[i])
  }
  return ALPHABET31[sum % 31]
}

export function isValidBagCode(code) {
  if (typeof code !== 'string') return false
  const m = BAG_CODE_RE.exec(code)
  if (!m) return false
  const [, spec, yymm, serial, check] = m
  return checkChar(spec + yymm + serial) === check
}

// 去空白、转大写；扫到二维码 URL（…/m/bag/{bagCode}）时取出袋码部分
export function normalizeBagCode(input) {
  if (typeof input !== 'string') return ''
  const fromUrl = /\/m\/bag\/([^/?#\s]+)/i.exec(input)
  const raw = fromUrl ? fromUrl[1] : input
  return raw.replace(/\s+/g, '').toUpperCase()
}
