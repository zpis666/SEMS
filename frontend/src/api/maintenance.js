// 维修报废（基线 6 快递袋组中的维修与记录 4 个端点；路径以 MaintenanceController 为准）
import http from '@/utils/request'

/** POST /bags/{bagCode}/repair 报修（T11）。body: RepairReq {description ≤ 200，必填} */
export function repairBag(bagCode, data, config) {
  return http.post(`/bags/${encodeURIComponent(bagCode)}/repair`, data, config)
}

/** POST /bags/{bagCode}/repair-complete 修复完成（T12）。body: RepairDoneReq {remark ≤ 300} */
export function completeRepair(bagCode, data, config) {
  return http.post(`/bags/${encodeURIComponent(bagCode)}/repair-complete`, data, config)
}

/** POST /bags/{bagCode}/scrap 报废（T13）。body: ScrapReq {reason ≤ 200，必填} */
export function scrapBag(bagCode, data, config) {
  return http.post(`/bags/${encodeURIComponent(bagCode)}/scrap`, data, config)
}

/** GET /maintenance-records 维修报废记录。query: {type, status, bagCode, beginTime, endTime, pageNum, pageSize}，返回 PageResult<MaintenanceRecord> */
export function listMaintenanceRecords(params, config) {
  return http.get('/maintenance-records', { ...config, params })
}
