// 统计看板（基线 6 统计 4 个端点；路径以 StatsController 为准）
import http from '@/utils/request'

/** GET /stats/overview KPI，返回 OverviewVO {totalBags, statusDistribution, todayBorrowCount, holdingOrderCount, overdueOrderCount, turnover30d} */
export function getStatsOverview(config) {
  return http.get('/stats/overview', config)
}

/** GET /stats/order-trend?days= 订单趋势（按天），days 取值 1~90（C-25），返回 TrendVO {dates, pickup, send, finished} */
export function getOrderTrend(days, config) {
  return http.get('/stats/order-trend', { ...config, params: { days } })
}

/** GET /stats/stock-distribution 各站库存分布（按状态堆叠），返回 StockDistributionVO {stations, series} */
export function getStockDistribution(config) {
  return http.get('/stats/stock-distribution', config)
}

/** GET /stats/turnover?days= 各站周转率，days 取值 1~90（C-25），返回 StationTurnoverVO[] */
export function getTurnover(days, config) {
  return http.get('/stats/turnover', { ...config, params: { days } })
}
