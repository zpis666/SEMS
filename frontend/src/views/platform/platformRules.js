// 平台端纯规则与展示映射（无副作用，便于单元测试）。
// 数值口径照抄基线：C-04 / C-05 的常量取自 constants/limits.js。
import { ALLOCATION_LOST_HOURS, LOST_DAYS } from '@/constants/limits'
import { isValidBagCode, normalizeBagCode } from '@/utils/bagCode'
import { toDate } from '@/utils/format'

const DAY_MS = 24 * 60 * 60 * 1000
const HOUR_MS = 60 * 60 * 1000

export { ALLOCATION_LOST_HOURS }

// PG-18 周转率周期切换（C-25 取值范围内的常用档，默认 30 天）
export const DAYS_OPTIONS = [7, 30, 90]

// 基线 4.2 在持订单：额度与"确认遗失"的前置状态（T16 要求订单为在持状态）
export const HOLDING_ORDER_STATUSES = ['PENDING_USE', 'IN_USE', 'RETURNING']

export function isHoldingOrder(status) {
  return HOLDING_ORDER_STATUSES.includes(status)
}

// C-04：取袋满 LOST_DAYS 天后才可确认遗失。days 为距可确认还需的整天数（向上取整），仅供提示
export function lostConfirmWait(borrowedAt, now = Date.now()) {
  const borrowed = toDate(borrowedAt)
  if (!borrowed) return { ready: false, days: LOST_DAYS }
  const remain = LOST_DAYS * DAY_MS - (now - borrowed.getTime())
  return remain <= 0 ? { ready: true, days: 0 } : { ready: false, days: Math.ceil(remain / DAY_MS) }
}

// C-05：调拨出库满 72 小时才可确认在途遗失。hours 为距可确认还需的整小时数（向上取整）
export function allocationLostWait(shippedAt, now = Date.now()) {
  const shipped = toDate(shippedAt)
  if (!shipped) return { ready: false, hours: ALLOCATION_LOST_HOURS }
  const remain = ALLOCATION_LOST_HOURS * HOUR_MS - (now - shipped.getTime())
  return remain <= 0 ? { ready: true, hours: 0 } : { ready: false, hours: Math.ceil(remain / HOUR_MS) }
}

// 调拨单取消：仅 CREATED 且无出库明细（基线 6、UC-P-03）
export function canCancelAllocation(allocation) {
  return allocation?.status === 'CREATED' && !(allocation.shippedCount > 0)
}

// 在途遗失入口：调拨单处于在途（IN_TRANSIT）时才有可确认的在途袋
export function canMarkAllocationLost(allocation) {
  return allocation?.status === 'IN_TRANSIT'
}

// 低库存：可用库存低于预警阈值（与后端 StationInventoryVO.belowWarning 同口径）
export function isBelowWarning(station) {
  return Number(station?.available) < Number(station?.warnThreshold)
}

// 调拨明细中处于出库状态的袋（可确认在途遗失的候选）
export function shippedItems(items) {
  return (items ?? []).filter((item) => item.status === 'SHIPPED')
}

// 粘贴清单解析：按空白、逗号、分号切分；每项规范化（去空白、转大写、取二维码 URL 中的袋码）后去重。
// 格式或校验位不对的单列为 invalid，不进入 codes。
export function parseBagCodeList(text) {
  const tokens = String(text ?? '')
    .split(/[\s,，;；]+/)
    .map(normalizeBagCode)
    .filter(Boolean)
  const codes = []
  const invalid = []
  for (const code of tokens) {
    if (!isValidBagCode(code)) {
      if (!invalid.includes(code)) invalid.push(code)
    } else if (!codes.includes(code)) {
      codes.push(code)
    }
  }
  return { codes, invalid }
}

const pad = (n) => String(n).padStart(2, '0')

// 本地时间格式化：sep 为 'T'（订单查询 ISO）或 ' '（审计查询 yyyy-MM-dd HH:mm:ss）
export function formatLocalDateTime(value, sep = 'T') {
  const d = value instanceof Date ? value : toDate(value)
  if (!d) return undefined
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}${sep}${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

// el-date-picker 的 datetimerange 值 [begin, end] → 查询参数（缺省的一端不传）
export function rangeToQuery(range, sep = 'T') {
  const [begin, end] = Array.isArray(range) ? range : []
  return {
    beginTime: formatLocalDateTime(begin, sep),
    endTime: formatLocalDateTime(end, sep),
  }
}

// 审计参数（后端已脱敏）：尽量格式化为 JSON 文本，解析失败按原文显示
export function prettyParams(text) {
  if (!text) return '（无参数）'
  try {
    return JSON.stringify(JSON.parse(text), null, 2)
  } catch {
    return text
  }
}

// 展示映射：类型名 → el-tag type（颜色只用 Element Plus 语义类型，实际色值由令牌覆盖）
export const ALLOCATION_STATUS_TYPE = {
  CREATED: 'info',
  IN_TRANSIT: 'primary',
  COMPLETED: 'success',
  CANCELLED: 'info',
}

export const ALLOCATION_ITEM_TYPE = {
  SHIPPED: 'primary',
  RECEIVED: 'success',
  LOST: 'danger',
}

export const AUDIT_RESULT_TYPE = {
  SUCCESS: 'success',
  FAIL: 'warning',
  DENIED: 'danger',
}

export const ROLE_TYPE = {
  USER: 'info',
  STATION_ADMIN: 'success',
  PLATFORM_ADMIN: 'primary',
}
