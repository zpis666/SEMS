// 站点端页面共用的纯函数（无请求、无 DOM），供各页面与 UT-FE 单测使用。
import { ElMessage } from 'element-plus'
import { BAG_STATUS } from '@/constants/status'
import { FALLBACK_TEXT } from '@/constants/errors'
import { BATCH_MAX_SIZE } from '@/constants/limits'
import { isValidBagCode, normalizeBagCode } from '@/utils/bagCode'

// 调拨单可出库：本站为源站、单据未取消未完成、且未点"出库完成"（基线 4.6、T14 前置校验）
const OPEN_ALLOCATION_STATUSES = ['CREATED', 'IN_TRANSIT']

export function openForDispatch(orders, stationId) {
  return (orders ?? []).filter(
    (order) =>
      order.fromStationId === stationId
      && OPEN_ALLOCATION_STATUSES.includes(order.status)
      && order.dispatchFinished !== true,
  )
}

// 本站为目标站且在途的调拨单才可核收（T15）
export function awaitingReceive(orders, stationId) {
  return (orders ?? []).filter((order) => order.toStationId === stationId && order.status === 'IN_TRANSIT')
}

// 剩余可出库数 = 计划数 - 已出库数（后端 4008 同样以此为界）
export function remainingPlan(order) {
  const planned = Number(order?.plannedCount ?? 0)
  const shipped = Number(order?.shippedCount ?? 0)
  return Math.max(planned - shipped, 0)
}

// 袋码查询参数（工作台 ?codes=A,B 预填回收清单）：去空白转大写、丢弃重复，格式或校验位不对的单列出
export function parseCodesQuery(raw, max = BATCH_MAX_SIZE) {
  const text = Array.isArray(raw) ? raw.join(',') : String(raw ?? '')
  const valid = []
  const invalid = []
  for (const piece of text.split(/[,，\s]+/)) {
    const code = normalizeBagCode(piece)
    if (!code) continue
    if (!isValidBagCode(code)) {
      if (!invalid.includes(code)) invalid.push(code)
      continue
    }
    if (!valid.includes(code)) valid.push(code)
  }
  return { codes: valid.slice(0, max), invalid, truncated: valid.length > max }
}

// 日期时间选择器输出 "yyyy-MM-dd HH:mm:ss"；后端 LocalDateTime 参数要求 ISO 形式（中间为 T）
export function toApiDateTime(value) {
  if (!value) return undefined
  return String(value).trim().replace(' ', 'T')
}

// 时间范围 [begin, end] → 查询参数；空端不传
export function rangeParams(range, beginKey = 'beginTime', endKey = 'endTime') {
  const [begin, end] = Array.isArray(range) ? range : []
  const out = {}
  const beginValue = toApiDateTime(begin)
  const endValue = toApiDateTime(end)
  if (beginValue) out[beginKey] = beginValue
  if (endValue) out[endKey] = endValue
  return out
}

// 写操作失败：拦截器已按错误码映射成中文（ApiError.message），这里只负责提示
export function notifyError(err) {
  ElMessage.error(err?.message || FALLBACK_TEXT)
}

// 出入库方向标签颜色：入为成功色、出为警示色（方向不为 NONE 时才会出现在流水里）
export function stockDirectionType(direction) {
  if (direction === 'IN') return 'success'
  if (direction === 'OUT') return 'warning'
  return 'info'
}

export function bagStatusLabel(status) {
  if (!status) return '—'
  return BAG_STATUS[status]?.label ?? status
}

// 盘盈项的原因（SDS 5.3.4，中文分类）：库中无此袋 / 他站袋 / 本站非空闲袋
export function extraReason(item, stationId) {
  if (item.status === 'NOT_FOUND') return '库中不存在该袋码'
  if (item.stationId != null && item.stationId !== stationId) return `他站袋（所属站点 ${item.stationId}）`
  if (item.status && item.status !== 'IDLE') return `本站袋状态为${bagStatusLabel(item.status)}，非空闲`
  return '账面外的实物'
}

// 盘盈且为配送中或丢失的袋可走回收确认（SDS 5.3.4、T06~T08）；其余盘盈线下处理
export function recyclableExtraCodes(diff) {
  return (diff?.extra ?? [])
    .filter((item) => item.status === 'DELIVERING' || item.status === 'LOST')
    .map((item) => item.bagCode)
}

// 批量结果中失败袋码（仅保留失败项用）
export function failedCodesOf(result) {
  return (result?.items ?? []).filter((item) => item.success !== true).map((item) => item.bagCode)
}

// 消毒结果里是否有袋复用次数已达上限（4006，须报废）
export function hasUseLimit(result) {
  return (result?.items ?? []).some((item) => item.code === 4006)
}

// 一次性去重（保持首次出现顺序）
export function uniqueCodes(list) {
  return [...new Set(list ?? [])]
}
