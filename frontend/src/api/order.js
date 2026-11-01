// 订单（基线 6 用户订单 6 个端点 + 订单管理 2 个端点；路径以 OrderController / OrderAdminController 为准）
import http from '@/utils/request'

/** POST /orders 扫码取袋（T02）。body: BorrowReq {bagCode, orderType: PICKUP|SEND, clientRequestId(UUID)}，返回 OrderVO */
export function borrowBag(data, config) {
  return http.post('/orders', data, config)
}

/** POST /orders/{orderNo}/cancel 撤回（T03），无请求体 */
export function cancelOrder(orderNo, config) {
  return http.post(`/orders/${encodeURIComponent(orderNo)}/cancel`, undefined, config)
}

/** POST /orders/{orderNo}/start 启用登记（T04）。body: StartReq {pickupCodes, parcelCount, expressCompany, trackingNo, recipientName, recipientPhone} */
export function startOrder(orderNo, data, config) {
  return http.post(`/orders/${encodeURIComponent(orderNo)}/start`, data, config)
}

/** POST /orders/{orderNo}/return 申报归还（T05）。body: ReturnReq {returnStationId} */
export function declareReturn(orderNo, data, config) {
  return http.post(`/orders/${encodeURIComponent(orderNo)}/return`, data, config)
}

/** GET /orders/mine 本人订单分页（含在持袋数）。query: OrderQuery，返回 MyOrderPageVO {records, total, pageNum, pageSize, holdingCount} */
export function listMyOrders(params, config) {
  return http.get('/orders/mine', { ...config, params })
}

/** GET /orders/{orderNo} 订单详情（含袋流转时间线），返回 OrderDetailVO {order, timeline} */
export function getOrderDetail(orderNo, config) {
  return http.get(`/orders/${encodeURIComponent(orderNo)}`, config)
}

/** GET /orders 订单查询（站管限本站相关）。query: OrderQuery {orderNo, bagCode, status, orderType, overdue, stationId, beginTime, endTime, pageNum, pageSize}，返回 PageResult<OrderVO> */
export function listOrders(params, config) {
  return http.get('/orders', { ...config, params })
}

/** POST /orders/{orderNo}/lost 确认遗失（T16）。body: LostReq {reason ≤ 200，必填} */
export function confirmOrderLost(orderNo, data, config) {
  return http.post(`/orders/${encodeURIComponent(orderNo)}/lost`, data, config)
}
