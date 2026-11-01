// 消毒（基线 6 消毒 2 个端点；路径以 DisinfectController 为准）
import http from '@/utils/request'

/** POST /disinfections 消毒登记（逐袋结果，T09/T10）。body: DisinfectReq {method: UV|SPRAY|HEAT, items: [{bagCode, result: PASS|FAIL, defectDesc}]}，返回 DisinfectBatchVO {batchNo, total, success, failed, items} */
export function submitDisinfection(data, config) {
  return http.post('/disinfections', data, config)
}

/** GET /disinfections 消毒记录。query: {batchNo, bagCode, result, method, stationId, beginTime, endTime, pageNum, pageSize}，返回 PageResult<DisinfectRecordVO> */
export function listDisinfections(params, config) {
  return http.get('/disinfections', { ...config, params })
}
