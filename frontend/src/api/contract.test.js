import { describe, expect, it } from 'vitest'
import * as auth from '@/api/auth'
import * as user from '@/api/user'
import * as station from '@/api/station'
import * as bag from '@/api/bag'
import * as maintenance from '@/api/maintenance'
import * as order from '@/api/order'
import * as recycle from '@/api/recycle'
import * as disinfect from '@/api/disinfect'
import * as inventory from '@/api/inventory'
import * as allocation from '@/api/allocation'
import * as stockRecord from '@/api/stockRecord'
import * as stats from '@/api/stats'
import * as audit from '@/api/audit'
import * as health from '@/api/health'
import http from '@/utils/request'

// 契约表：函数名、方法、路径模板（照后端 Controller，基线第 6 章）、调用参数
// 约定：路径参数总是第一个参数，模板中的 {x} 以它替换
const BAG = 'SJB-L-2609-00001-5'
const CONTRACT = [
  // 认证（4）
  ['getCaptcha', 'GET', '/auth/captcha', []],
  ['register', 'POST', '/auth/register', [{}]],
  ['login', 'POST', '/auth/login', [{}]],
  ['logout', 'POST', '/auth/logout', []],
  // 用户（8）
  ['getMe', 'GET', '/users/me', []],
  ['updateMe', 'PUT', '/users/me', [{}]],
  ['changePassword', 'PUT', '/users/me/password', [{}]],
  ['listUsers', 'GET', '/users', [{ pageNum: 1 }]],
  ['createUser', 'POST', '/users', [{}]],
  ['updateUser', 'PUT', '/users/{id}', [7, {}]],
  ['updateUserStatus', 'PUT', '/users/{id}/status', [7, {}]],
  ['resetUserPassword', 'POST', '/users/{id}/password-reset', [7]],
  // 站点（6）
  ['listStations', 'GET', '/stations', []],
  ['listStationWarnings', 'GET', '/stations/warnings', []],
  ['createStation', 'POST', '/stations', [{}]],
  ['updateStation', 'PUT', '/stations/{id}', [7, {}]],
  ['updateStationStatus', 'PUT', '/stations/{id}/status', [7, {}]],
  ['getStationInventory', 'GET', '/stations/{id}/inventory', [7]],
  // 快递袋（7）
  ['createBagBatch', 'POST', '/bags/batch', [{}]],
  ['listBags', 'GET', '/bags', [{}]],
  ['downloadQrcodeZip', 'GET', '/bags/qrcodes', ['BB202611010001']],
  ['getBag', 'GET', '/bags/{bagCode}', [BAG]],
  ['getBagTrace', 'GET', '/bags/{bagCode}/trace', [BAG]],
  ['getBagQrcode', 'GET', '/bags/{bagCode}/qrcode', [BAG]],
  ['stockInBags', 'POST', '/bags/stock-in', [{}]],
  // 维修报废（4）
  ['repairBag', 'POST', '/bags/{bagCode}/repair', [BAG, {}]],
  ['completeRepair', 'POST', '/bags/{bagCode}/repair-complete', [BAG, {}]],
  ['scrapBag', 'POST', '/bags/{bagCode}/scrap', [BAG, {}]],
  ['listMaintenanceRecords', 'GET', '/maintenance-records', [{}]],
  // 订单（8）
  ['borrowBag', 'POST', '/orders', [{}]],
  ['cancelOrder', 'POST', '/orders/{orderNo}/cancel', ['OD1']],
  ['startOrder', 'POST', '/orders/{orderNo}/start', ['OD1', {}]],
  ['declareReturn', 'POST', '/orders/{orderNo}/return', ['OD1', {}]],
  ['listMyOrders', 'GET', '/orders/mine', [{}]],
  ['getOrderDetail', 'GET', '/orders/{orderNo}', ['OD1']],
  ['listOrders', 'GET', '/orders', [{}]],
  ['confirmOrderLost', 'POST', '/orders/{orderNo}/lost', ['OD1', {}]],
  // 回收（2）
  ['confirmRecycle', 'POST', '/recycles', [{}]],
  ['listPendingRecycles', 'GET', '/recycles/pending', []],
  // 消毒（2）
  ['submitDisinfection', 'POST', '/disinfections', [{}]],
  ['listDisinfections', 'GET', '/disinfections', [{}]],
  // 盘点（2）
  ['submitInventoryCheck', 'POST', '/inventory-checks', [{}]],
  ['listInventoryChecks', 'GET', '/inventory-checks', [{}]],
  // 调拨（7）
  ['createAllocation', 'POST', '/allocations', [{}]],
  ['listAllocations', 'GET', '/allocations', [{}]],
  ['getAllocation', 'GET', '/allocations/{id}', [7]],
  ['dispatchAllocation', 'POST', '/allocations/{id}/dispatch', [7, {}]],
  ['receiveAllocation', 'POST', '/allocations/{id}/receive', [7, {}]],
  ['cancelAllocation', 'POST', '/allocations/{id}/cancel', [7]],
  ['markAllocationLost', 'POST', '/allocations/{id}/lost', [7, {}]],
  // 出入库（1）
  ['listStockRecords', 'GET', '/stock-records', [{}]],
  // 统计（4）
  ['getStatsOverview', 'GET', '/stats/overview', []],
  ['getOrderTrend', 'GET', '/stats/order-trend', [30]],
  ['getStockDistribution', 'GET', '/stats/stock-distribution', []],
  ['getTurnover', 'GET', '/stats/turnover', [30]],
  // 审计（1）
  ['listAuditLogs', 'GET', '/audit-logs', [{}]],
  // 健康检查（1，不在 /api/v1 下）
  ['getHealth', 'GET', '/api/health', []],
]

const MODULES = { auth, user, station, bag, maintenance, order, recycle, disinfect, inventory, allocation, stockRecord, stats, audit, health }

// 捕获请求的 adapter：不发网络请求，返回统一 Result 包裹（blob 接口返回 Blob）
function captureInto(sink) {
  return async (config) => {
    sink.push(config)
    const isBlob = config.responseType === 'blob'
    return {
      data: isBlob ? new Blob(['x']) : { code: 0, message: 'success', data: null, status: 'UP' },
      status: 200,
      statusText: 'OK',
      headers: {},
      config,
      request: {},
    }
  }
}

// UT-FE：api 层 57 端点契约（任务书 F1A 第 7 节）
describe('api 契约（57 端点）', () => {
  it('契约表为 57 行，且与各模块导出的函数集合完全一致', () => {
    expect(CONTRACT).toHaveLength(57)
    const exported = Object.entries(MODULES).flatMap(([, mod]) =>
      Object.entries(mod)
        .filter(([, value]) => typeof value === 'function')
        .map(([name]) => name),
    )
    expect(exported).toHaveLength(57)
    expect([...exported].sort()).toEqual(CONTRACT.map(([name]) => name).sort())
  })

  it.each(CONTRACT)('%s → %s %s', async (name, method, template, args) => {
    const fn = Object.values(MODULES)
      .map((mod) => mod[name])
      .find((value) => typeof value === 'function')
    const sink = []
    const config = { adapter: captureInto(sink) }
    await fn(...args, config)

    expect(sink).toHaveLength(1)
    const captured = sink[0]
    expect(captured.method.toUpperCase()).toBe(method)

    // 模板中的路径参数替换为调用参数；健康检查模板已是完整路径，其余拼接 /api/v1 前缀
    const filled = template.replace(/\{\w+\}/g, () => encodeURIComponent(String(args[0])))
    const expectedPath = template === '/api/health' ? filled : `/api/v1${filled}`
    const { pathname } = new URL(http.getUri(captured), 'http://localhost')
    expect(pathname).toBe(expectedPath)
  })

  it('下载类接口请求 blob 响应，批量接口透传 silent 配置', async () => {
    const sink = []
    await bag.downloadQrcodeZip('BB202611010001', { adapter: captureInto(sink) })
    expect(sink[0].responseType).toBe('blob')
    expect(sink[0].params).toEqual({ batchNo: 'BB202611010001' })

    const batchSink = []
    await disinfect.submitDisinfection({ method: 'UV', items: [] }, { silent: true, adapter: captureInto(batchSink) })
    expect(batchSink[0].silent).toBe(true)
  })

  it('请求体字段名与后端 DTO 逐字一致（StartReq、BorrowReq、DispatchReq）', async () => {
    const sink = []
    const adapter = captureInto(sink)
    const start = {
      pickupCodes: 'A1,B2',
      parcelCount: 2,
      expressCompany: 'SF',
      trackingNo: 'SF1234567890',
      recipientName: '张三',
      recipientPhone: '13800138000',
    }
    await order.startOrder('OD1', start, { adapter })
    expect(JSON.parse(sink[0].data)).toEqual(start)

    const borrow = { bagCode: BAG, orderType: 'PICKUP', clientRequestId: '0b1d2c3e-1111-4222-8333-444455556666' }
    await order.borrowBag(borrow, { adapter })
    expect(JSON.parse(sink[1].data)).toEqual(borrow)

    await allocation.dispatchAllocation(7, { bagCodes: [BAG], finish: true }, { adapter })
    expect(JSON.parse(sink[2].data)).toEqual({ bagCodes: [BAG], finish: true })
  })

  it('列表查询参数原样进入 query（BagListQuery、OrderQuery 字段）', async () => {
    const sink = []
    const adapter = captureInto(sink)
    await bag.listBags({ stationId: 1, status: 'IDLE', spec: 'L', batchNo: 'BB202611010001', pageNum: 2, pageSize: 20 }, { adapter })
    expect(sink[0].params).toEqual({ stationId: 1, status: 'IDLE', spec: 'L', batchNo: 'BB202611010001', pageNum: 2, pageSize: 20 })
  })
})
