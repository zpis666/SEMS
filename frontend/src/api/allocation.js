// 站间调拨（基线 6 调拨 7 个端点；路径以 AllocationController 为准）
import http from '@/utils/request'

/** POST /allocations 创建调拨单。body: CreateAllocationReq {fromStationId, toStationId, plannedCount ≥ 1, remark ≤ 200}，返回 AllocationVO */
export function createAllocation(data, config) {
  return http.post('/allocations', data, config)
}

/** GET /allocations 调拨单列表（站管限本站为源或目标）。query: {status, stationId, pageNum, pageSize}，返回 PageResult<AllocationVO> */
export function listAllocations(params, config) {
  return http.get('/allocations', { ...config, params })
}

/** GET /allocations/{id} 调拨单详情含明细，返回 AllocationDetailVO {order, items} */
export function getAllocation(id, config) {
  return http.get(`/allocations/${encodeURIComponent(id)}`, config)
}

/** POST /allocations/{id}/dispatch 调拨出库（批量，T14；finish=true 点出库完成）。body: DispatchReq {bagCodes, finish}，返回 BatchResult */
export function dispatchAllocation(id, data, config) {
  return http.post(`/allocations/${encodeURIComponent(id)}/dispatch`, data, config)
}

/** POST /allocations/{id}/receive 调拨核收（批量，T15）。body: BagCodesReq {bagCodes}，返回 BatchResult */
export function receiveAllocation(id, data, config) {
  return http.post(`/allocations/${encodeURIComponent(id)}/receive`, data, config)
}

/** POST /allocations/{id}/cancel 取消调拨单（仅 CREATED 且无出库明细），无请求体 */
export function cancelAllocation(id, config) {
  return http.post(`/allocations/${encodeURIComponent(id)}/cancel`, undefined, config)
}

/** POST /allocations/{id}/lost 确认在途遗失（批量，T17）。body: BagCodesReq {bagCodes}，返回 BatchResult */
export function markAllocationLost(id, data, config) {
  return http.post(`/allocations/${encodeURIComponent(id)}/lost`, data, config)
}
