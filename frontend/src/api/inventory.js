// 库存盘点（基线 6 盘点 2 个端点；路径以 InventoryController 为准）
import http from '@/utils/request'

/** POST /inventory-checks 提交盘点（实盘袋码清单）。body: InventoryCheckReq {bagCodes, remark ≤ 200}，返回 InventoryCheckVO */
export function submitInventoryCheck(data, config) {
  return http.post('/inventory-checks', data, config)
}

/** GET /inventory-checks 盘点记录（含差异详情）。query: {stationId, pageNum, pageSize}，返回 PageResult<InventoryCheckVO> */
export function listInventoryChecks(params, config) {
  return http.get('/inventory-checks', { ...config, params })
}
