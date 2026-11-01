// 回收（基线 6 回收 2 个端点；路径以 RecycleController 为准）
import http from '@/utils/request'

/** POST /recycles 回收确认（批量，按袋状态路由 T06/T07/T08）。body: RecycleReq {bagCodes, remark ≤ 200}，返回 BatchResult */
export function confirmRecycle(data, config) {
  return http.post('/recycles', data, config)
}

/** GET /recycles/pending 本站待回收（申报归还到本站的 RETURNING 订单），返回 PendingRecycleVO[] {orderNo, bagCode, orderType, returnDeclaredAt, userPhoneMask} */
export function listPendingRecycles(config) {
  return http.get('/recycles/pending', config)
}
