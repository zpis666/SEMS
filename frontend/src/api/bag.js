// 快递袋（基线 6 快递袋 7 个端点；路径以 BagController 为准，维修报废在 maintenance.js）
import http from '@/utils/request'

/** POST /bags/batch 批量建档（T00）。body: BatchCreateReq {stationId, spec: S|M|L, count ≤ C-08}，返回 BatchCreatedVO {batchNo, count, bagCodes} */
export function createBagBatch(data, config) {
  return http.post('/bags/batch', data, config)
}

/** GET /bags 袋台账（站管限本站）。query: {stationId, status, spec, batchNo, bagCode, orderBy, pageNum, pageSize}，返回 PageResult<BagListVO> */
export function listBags(params, config) {
  return http.get('/bags', { ...config, params })
}

/** GET /bags/qrcodes?batchNo= 按建档批次下载二维码 ZIP（blob，返回完整响应，文件名取 Content-Disposition） */
export function downloadQrcodeZip(batchNo, config) {
  return http.get('/bags/qrcodes', { ...config, params: { batchNo }, responseType: 'blob' })
}

/** GET /bags/{bagCode} 扫码查袋（用户只返回最小信息），返回 BagDetailVO */
export function getBag(bagCode, config) {
  return http.get(`/bags/${encodeURIComponent(bagCode)}`, config)
}

/** GET /bags/{bagCode}/trace 流转追溯，返回 BagTraceVO[] */
export function getBagTrace(bagCode, config) {
  return http.get(`/bags/${encodeURIComponent(bagCode)}/trace`, config)
}

/** GET /bags/{bagCode}/qrcode 单袋二维码 PNG（blob，返回完整响应） */
export function getBagQrcode(bagCode, config) {
  return http.get(`/bags/${encodeURIComponent(bagCode)}/qrcode`, { ...config, responseType: 'blob' })
}

/** POST /bags/stock-in 新袋入库（批量，T01）。body: StockInReq {bagCodes}，返回 BatchResult {total, success, failed, items} */
export function stockInBags(data, config) {
  return http.post('/bags/stock-in', data, config)
}
