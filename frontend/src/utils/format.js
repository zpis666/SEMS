// 展示格式化。后端 LocalDateTime 为无时区字符串（东八区），按本地时间解析。

const DAY_MS = 24 * 60 * 60 * 1000
const EMPTY = '—'

const pad = (n) => String(n).padStart(2, '0')

export function toDate(value) {
  if (value == null || value === '') return null
  const normalized = typeof value === 'string' ? value.replace(' ', 'T') : value
  const d = normalized instanceof Date ? normalized : new Date(normalized)
  return Number.isNaN(d.getTime()) ? null : d
}

// 2026-11-01 09:30:00
export function formatDateTime(value) {
  const d = toDate(value)
  if (!d) return EMPTY
  return `${formatDate(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

// 2026-11-01
export function formatDate(value) {
  const d = toDate(value)
  if (!d) return EMPTY
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

// 相对时间：刚刚 / 5 分钟前 / 3 小时前 / 3 天前；超过 30 天显示日期
export function fromNow(value, now = Date.now()) {
  const d = toDate(value)
  if (!d) return EMPTY
  const diff = now - d.getTime()
  if (diff < 60 * 1000) return '刚刚'
  if (diff < 60 * 60 * 1000) return `${Math.floor(diff / (60 * 1000))} 分钟前`
  if (diff < DAY_MS) return `${Math.floor(diff / (60 * 60 * 1000))} 小时前`
  if (diff < 30 * DAY_MS) return `${Math.floor(diff / DAY_MS)} 天前`
  return formatDate(d)
}

// 距今整天数（向下取整；未来时间按 0）
export function daysSince(value, now = Date.now()) {
  const d = toDate(value)
  if (!d) return null
  return Math.max(0, Math.floor((now - d.getTime()) / DAY_MS))
}

// 输入为比值（0.35 → 35.0%）
export function formatPercent(ratio, digits = 1) {
  if (typeof ratio !== 'number' || !Number.isFinite(ratio)) return EMPTY
  return `${(ratio * 100).toFixed(digits)}%`
}

// 手机号掩码（与后端 MaskUtils 一致：前 3 后 4）；非 11 位数字显示占位
export function maskPhone(phone) {
  if (typeof phone !== 'string' || !/^\d{11}$/.test(phone)) return '—'
  return `${phone.slice(0, 3)}****${phone.slice(7)}`
}
