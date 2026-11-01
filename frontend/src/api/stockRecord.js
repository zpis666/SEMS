// 出入库流水（基线 6 出入库 1 个端点；路径以 StockRecordController 为准，数据来自流转日志）
import http from '@/utils/request'

/** GET /stock-records 出入库流水（方向不为 NONE 的流转记录）。query: {bagCode, direction: IN|OUT|NONE, event, stationId, beginTime, endTime, pageNum, pageSize}，返回 PageResult<StockRecordVO> */
export function listStockRecords(params, config) {
  return http.get('/stock-records', { ...config, params })
}
