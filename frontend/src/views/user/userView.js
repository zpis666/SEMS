// 用户端页面共用的纯函数与常量（PG-05、PG-07、PG-08）。
// 只放展示与分组逻辑，业务列表数据仍由各页面自己持有，不进 store（SDS 10.3）。
import { toDate } from '@/utils/format'

export const ORDER_PAGE_SIZE = 10
// 首页"进行中订单"最多展示的条数（PG-05）
export const HOME_ORDER_LIMIT = 3

// 进行中 = 在持的三种订单状态（基线 4.2），首页汇总用；PG-07 按单状态分页，不在此合并
export const IN_PROGRESS_STATUSES = ['PENDING_USE', 'IN_USE', 'RETURNING']

// 按取袋时间倒序（最近的在前）；缺时间的排在最后
export function sortByBorrowedAt(orders) {
  return [...orders].sort((a, b) => borrowedMs(b) - borrowedMs(a))
}

function borrowedMs(order) {
  return toDate(order?.borrowedAt)?.getTime() ?? 0
}

// 站点 id → 名称。用户只能看到启用站点，停用站点名称查不到时显示编号（不影响列表）
export function stationNameMap(stations) {
  const map = {}
  for (const station of stations ?? []) {
    if (station?.id != null) map[station.id] = station.name
  }
  return map
}

export function stationLabel(map, id) {
  if (id == null) return ''
  return map[id] || `站点 ${id}`
}
