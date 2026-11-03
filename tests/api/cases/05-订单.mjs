// 05-订单：扫码取袋（T02，C-01/4001/4003/4004/4002）、撤回（T03）、启用登记（T04，C-29 边界）、申报归还（T05）、
// 订单查询与数据权限（2002）、确认遗失（T16，C-04 时限，夹具回拨）。
import { randomInt } from 'node:crypto'
import { query, backdateOrderBorrowed } from './_db.mjs'
import { redisCli } from '../lib/captcha.mjs'
import { sleep } from '../lib/env.mjs'
import {
  ORDER_RE, bagStatus, borrowBag, bagInfo, checkDigitOf, expectErr, expectOk, makeBagCode, makeIdleBags, newUser,
  send, stationInv, uuid, loginOrFail, randLetters,
} from './_common.mjs'

const rand6 = () => String(randomInt(1_000_000)).padStart(6, '0')

export default async function (t) {
  const { case: c, world } = t
  const S = {}
  const P = () => world.platform.token
  const E = () => world.eastAdmin.token
  const pool = () => S.pool
  const stat = async (ctx, token, orderNo) => (await send(ctx, 'GET', `/orders/${orderNo}`, { token })).data?.order?.status
  const pick = (i) => S.pool[i]
  const sendStart = (ctx, token, orderNo, body) => send(ctx, 'POST', `/orders/${orderNo}/start`, { token, body })

  c('API-订单-01', '建立袋池：ST001 建档并入库 12 只（L）→ 可用库存 +12', async (ctx) => {
    const before = (await stationInv(ctx, P(), world.east.id)).available
    S.pool = await makeIdleBags(ctx, { token: P() }, world.eastAdmin, world.east.id, 'L', 12)
    const after = (await stationInv(ctx, P(), world.east.id)).available
    ctx.expect('袋池 12 只', 12, S.pool.length)
    ctx.expect('可用库存增量 +12', 12, after - before)
  }, { endpoint: ['POST /api/v1/bags/batch', 'POST /api/v1/bags/stock-in'] })

  c('API-订单-02', '扫码取袋（PICKUP）成功：订单 PENDING_USE，袋 DELIVERING，本站可用库存 −1，在持袋数 1', async (ctx) => {
    S.u1 = await newUser(ctx, { nickname: '取袋用户甲' })
    S.u2 = await newUser(ctx, { nickname: '取袋用户乙' })
    const before = (await stationInv(ctx, P(), world.east.id)).available
    S.cid1 = uuid()
    const r = await borrowBag(ctx, S.u1, pick(0), 'PICKUP', S.cid1)
    expectOk(ctx, '取袋', r)
    ctx.expectTrue('订单号格式 OD+14位时间+4位随机', ORDER_RE.test(r.data?.orderNo ?? ''))
    ctx.expect('状态 PENDING_USE', 'PENDING_USE', r.data?.status)
    ctx.expect('袋码', pick(0), r.data?.bagCode)
    S.o1 = r.data.orderNo
    ctx.expect('袋状态 DELIVERING', 'DELIVERING', await bagStatus(ctx, P(), pick(0)))
    const after = (await stationInv(ctx, P(), world.east.id)).available
    ctx.expect('可用库存 −1', -1, after - before)
    const mine = await send(ctx, 'GET', '/orders/mine', { token: S.u1.token, query: { pageNum: 1, pageSize: 10 } })
    ctx.expect('在持袋数 holdingCount = 1', 1, mine.data?.holdingCount)
  }, { endpoint: ['POST /api/v1/orders', 'GET /api/v1/orders/mine'] })

  c('API-订单-03', '扫码取袋：同一袋已被取走 → 4001（409，无该状态转移登记）', async (ctx) => {
    const r = await borrowBag(ctx, S.u2, pick(0), 'PICKUP')
    expectErr(ctx, '已取走的袋', r, 409, 4001)
  }, { endpoint: 'POST /api/v1/orders' })

  c('API-订单-04', '扫码取袋：袋码不存在 → 3002（404）', async (ctx) => {
    const bj = new Date(Date.now() + 8 * 3600e3)
    const yymm = String(bj.getUTCFullYear()).slice(2) + String(bj.getUTCMonth() + 1).padStart(2, '0')
    const r = await borrowBag(ctx, S.u2, makeBagCode('S', yymm, 99998), 'PICKUP')
    expectErr(ctx, '袋不存在', r, 404, 3002)
  }, { endpoint: 'POST /api/v1/orders' })

  c('API-订单-05', '扫码取袋：订单类型非法 / clientRequestId 非 UUID → 3001（400）', async (ctx) => {
    const a = await borrowBag(ctx, S.u2, pick(9), 'RENT')
    expectErr(ctx, '类型非法', a, 400, 3001)
    const b = await borrowBag(ctx, S.u2, pick(9), 'PICKUP', 'not-a-uuid')
    expectErr(ctx, 'cid 非 UUID', b, 400, 3001)
  }, { endpoint: 'POST /api/v1/orders' })

  c('API-订单-06', '扫码取袋：同一 clientRequestId 重试 → 回放同一订单（幂等，基线 5.2）', async (ctx) => {
    const r = await borrowBag(ctx, S.u1, pick(0), 'PICKUP', S.cid1)
    expectOk(ctx, '重试', r)
    ctx.expect('回放同一订单号', S.o1, r.data?.orderNo)
    const mine = await send(ctx, 'GET', '/orders/mine', { token: S.u1.token, query: { pageNum: 1, pageSize: 10 } })
    ctx.expect('未新增订单（在持仍为 1）', 1, mine.data?.holdingCount)
  }, { endpoint: 'POST /api/v1/orders' })

  c('API-订单-07', '扫码取袋：同一用户再取两只（SEND 与 PICKUP）→ 在持 3 只', async (ctx) => {
    const a = await borrowBag(ctx, S.u1, pick(1), 'SEND')
    expectOk(ctx, '取袋 SEND', a)
    S.o2 = a.data.orderNo
    const b = await borrowBag(ctx, S.u1, pick(2), 'PICKUP')
    expectOk(ctx, '取袋 PICKUP', b)
    S.o3 = b.data.orderNo
    const mine = await send(ctx, 'GET', '/orders/mine', { token: S.u1.token, query: { pageNum: 1, pageSize: 10 } })
    ctx.expect('在持袋数 = 3', 3, mine.data?.holdingCount)
  }, { endpoint: 'POST /api/v1/orders' })

  c('API-订单-08', '扫码取袋：超过 C-01（在持已 3 只，第 4 只）→ 4004（409）', async (ctx) => {
    const r = await borrowBag(ctx, S.u1, pick(3), 'PICKUP')
    expectErr(ctx, '第 4 只', r, 409, 4004)
    ctx.expect('第 4 只袋仍 IDLE', 'IDLE', await bagStatus(ctx, P(), pick(3)))
  }, { endpoint: 'POST /api/v1/orders' })

  c('API-订单-09', '扫码取袋：站管令牌 → 2001（403）', async (ctx) => {
    const r = await borrowBag(ctx, { token: E(), id: world.eastAdmin.id }, pick(9), 'PICKUP')
    expectErr(ctx, '站管取袋', r, 403, 2001)
  }, { endpoint: 'POST /api/v1/orders' })

  c('API-订单-10', '并发同袋取袋（同一用户 5 路并发，同一袋）：仅 1 路成功，其余为 4001 / 4002', async (ctx) => {
    const burst = () => Promise.all(Array.from({ length: 5 }, () => borrowBag(ctx, S.u2, pick(4), 'PICKUP')))
    const rs = await burst()
    const codes = rs.map((r) => r.code)
    const ok = codes.filter((x) => x === 0).length
    ctx.expect('成功 1 路', 1, ok)
    ctx.expect('其余仅为 4001 或 4002', true, codes.filter((x) => x !== 0).every((x) => x === 4001 || x === 4002))
    S.burstSaw4002 = codes.includes(4002)
    S.burstCodes = codes
    S.burstOrder = rs.find((r) => r.code === 0)?.data?.orderNo ?? null
  }, { endpoint: 'POST /api/v1/orders' })

  c('API-订单-11', '撤回（T03）：PENDING_USE → CANCELLED，袋回到 IDLE，本站可用库存 +1，在持袋数减 1', async (ctx) => {
    const before = (await stationInv(ctx, P(), world.east.id)).available
    const r = await send(ctx, 'POST', `/orders/${S.o3}/cancel`, { token: S.u1.token })
    expectOk(ctx, '撤回', r)
    ctx.expect('订单 CANCELLED', 'CANCELLED', await stat(ctx, S.u1.token, S.o3))
    ctx.expect('袋 IDLE', 'IDLE', await bagStatus(ctx, P(), pick(2)))
    const after = (await stationInv(ctx, P(), world.east.id)).available
    ctx.expect('可用库存 +1', 1, after - before)
    const mine = await send(ctx, 'GET', '/orders/mine', { token: S.u1.token, query: { pageNum: 1, pageSize: 10 } })
    ctx.expect('在持袋数 = 2', 2, mine.data?.holdingCount)
  }, { endpoint: 'POST /api/v1/orders/{orderNo}/cancel' })

  c('API-订单-12', '扫码取袋（撤回后再取一只 PICKUP）→ 在持 3 只，订单 o4 用于后续启用/归还用例', async (ctx) => {
    const r = await borrowBag(ctx, S.u1, pick(3), 'PICKUP')
    expectOk(ctx, '取袋', r)
    S.o4 = r.data.orderNo
    const mine = await send(ctx, 'GET', '/orders/mine', { token: S.u1.token, query: { pageNum: 1, pageSize: 10 } })
    ctx.expect('在持袋数 = 3', 3, mine.data?.holdingCount)
  }, { endpoint: 'POST /api/v1/orders' })

  c('API-订单-13', '启用登记（PICKUP）成功：PENDING_USE → IN_USE，袋状态仍 DELIVERING', async (ctx) => {
    const r = await sendStart(ctx, S.u1.token, S.o1, { pickupCodes: '12345,67890', parcelCount: 2 })
    expectOk(ctx, '启用', r)
    ctx.expect('订单 IN_USE', 'IN_USE', await stat(ctx, S.u1.token, S.o1))
    ctx.expect('袋 DELIVERING', 'DELIVERING', await bagStatus(ctx, P(), pick(0)))
  }, { endpoint: 'POST /api/v1/orders/{orderNo}/start' })

  c('API-订单-14', '撤回：订单已 IN_USE → 4005（409）', async (ctx) => {
    const r = await send(ctx, 'POST', `/orders/${S.o1}/cancel`, { token: S.u1.token })
    expectErr(ctx, '使用中撤回', r, 409, 4005)
  }, { endpoint: 'POST /api/v1/orders/{orderNo}/cancel' })

  c('API-订单-15', '撤回：他人订单 → 2002（403，水平越权）', async (ctx) => {
    const r = await send(ctx, 'POST', `/orders/${S.o1}/cancel`, { token: S.u2.token })
    expectErr(ctx, '越权撤回', r, 403, 2002)
  }, { endpoint: 'POST /api/v1/orders/{orderNo}/cancel' })

  c('API-订单-16', '启用登记（SEND）：C-29 边界非法值（运单号 7/31 位、收件人 21 字、手机 10 位、快递公司枚举外）→ 均 3001，订单保持 PENDING_USE', async (ctx) => {
    const bad = [
      { expressCompany: 'SF', trackingNo: 'SF12345', recipientName: '张三', recipientPhone: '13812341234' },
      { expressCompany: 'SF', trackingNo: `SF${'1'.repeat(29)}`, recipientName: '张三', recipientPhone: '13812341234' },
      { expressCompany: 'SF', trackingNo: 'SF1234567890', recipientName: 'x'.repeat(21), recipientPhone: '13812341234' },
      { expressCompany: 'SF', trackingNo: 'SF1234567890', recipientName: '张三', recipientPhone: '1381234123' },
      { expressCompany: 'DHL', trackingNo: 'SF1234567890', recipientName: '张三', recipientPhone: '13812341234' },
      { expressCompany: 'SF', trackingNo: 'SF-123-456', recipientName: '张三', recipientPhone: '13812341234' },
    ]
    for (const body of bad) {
      const r = await sendStart(ctx, S.u1.token, S.o2, body)
      expectErr(ctx, `非法 ${JSON.stringify(body.trackingNo)}/${body.expressCompany}`, r, 400, 3001)
    }
    ctx.expect('订单仍 PENDING_USE', 'PENDING_USE', await stat(ctx, S.u1.token, S.o2))
  }, { endpoint: 'POST /api/v1/orders/{orderNo}/start' })

  c('API-订单-17', '启用登记（SEND）成功：运单号 12 位、手机号入库掩码；响应与明文不含完整手机号', async (ctx) => {
    S.trk = `SF${randLetters(6)}${rand6()}`
    const r = await sendStart(ctx, S.u1.token, S.o2, { expressCompany: 'SF', trackingNo: S.trk, recipientName: '张三', recipientPhone: '13812341234' })
    expectOk(ctx, '启用 SEND', r)
    ctx.expect('订单 IN_USE', 'IN_USE', await stat(ctx, S.u1.token, S.o2))
    const det = await send(ctx, 'GET', `/orders/${S.o2}`, { token: S.u1.token })
    ctx.expect('收件人手机号掩码 138****1234', '138****1234', det.data?.order?.recipientPhoneMask)
    ctx.expect('响应中不出现完整收件人手机号', false, JSON.stringify(det.body).includes('13812341234'))
  }, { endpoint: ['POST /api/v1/orders/{orderNo}/start', 'GET /api/v1/orders/{orderNo}'] })

  c('API-订单-18', '启用登记（SEND）：运单号（同公司）重复 → 4007（409）', async (ctx) => {
    S.u2b = await borrowBag(ctx, S.u2, pick(6), 'SEND')
    expectOk(ctx, '乙用户取 SEND 袋', S.u2b)
    const r = await sendStart(ctx, S.u2.token, S.u2b.data.orderNo, { expressCompany: 'SF', trackingNo: S.trk, recipientName: '李四', recipientPhone: '13912341234' })
    expectErr(ctx, '运单号重复', r, 409, 4007)
    S.o5 = S.u2b.data.orderNo
  }, { endpoint: ['POST /api/v1/orders/{orderNo}/start'] })

  c('API-订单-19', '启用登记（PICKUP）边界：parcelCount 0 / 11、pickupCodes 含非法字符 / 超 100 字符 → 均 3001', async (ctx) => {
    const bad = [
      { parcelCount: 0 },
      { parcelCount: 11 },
      { pickupCodes: 'AB#1', parcelCount: 1 },
      { pickupCodes: 'A'.repeat(101), parcelCount: 1 },
    ]
    for (const body of bad) {
      const r = await sendStart(ctx, S.u1.token, S.o4, body)
      expectErr(ctx, `非法 ${JSON.stringify(body).slice(0, 40)}`, r, 400, 3001)
    }
    ctx.expect('订单仍 PENDING_USE', 'PENDING_USE', await stat(ctx, S.u1.token, S.o4))
  }, { endpoint: 'POST /api/v1/orders/{orderNo}/start' })

  c('API-订单-20', '启用登记（PICKUP）上界：parcelCount 10、pickupCodes 恰 100 字符 → 成功', async (ctx) => {
    const r = await sendStart(ctx, S.u1.token, S.o4, { pickupCodes: 'A'.repeat(100), parcelCount: 10 })
    expectOk(ctx, '上界启用', r)
    ctx.expect('订单 IN_USE', 'IN_USE', await stat(ctx, S.u1.token, S.o4))
  }, { endpoint: 'POST /api/v1/orders/{orderNo}/start' })

  c('API-订单-21', '申报归还（T05）：IN_USE → RETURNING，记录归还站点 ST002', async (ctx) => {
    const r = await send(ctx, 'POST', `/orders/${S.o1}/return`, { token: S.u1.token, body: { returnStationId: world.west.id } })
    expectOk(ctx, '申报归还', r)
    const det = await send(ctx, 'GET', `/orders/${S.o1}`, { token: S.u1.token })
    ctx.expect('订单 RETURNING', 'RETURNING', det.data?.order?.status)
    ctx.expect('归还站点 ST002', world.west.id, det.data?.order?.returnStationId)
    ctx.expectTrue('已记录申报时间', Boolean(det.data?.order?.returnDeclaredAt))
    ctx.expect('袋仍 DELIVERING', 'DELIVERING', await bagStatus(ctx, P(), pick(0)))
  }, { endpoint: 'POST /api/v1/orders/{orderNo}/return' })

  c('API-订单-22', '申报归还：订单非 IN_USE（已 RETURNING）→ 4005（409）', async (ctx) => {
    const r = await send(ctx, 'POST', `/orders/${S.o1}/return`, { token: S.u1.token, body: { returnStationId: world.west.id } })
    expectErr(ctx, '重复申报', r, 409, 4005)
  }, { endpoint: 'POST /api/v1/orders/{orderNo}/return' })

  c('API-订单-23', '申报归还：归还站点已停用（站点 D）→ 4009（409）', async (ctx) => {
    const r = await send(ctx, 'POST', `/orders/${S.o4}/return`, { token: S.u1.token, body: { returnStationId: world.stationD.id } })
    expectErr(ctx, '归还到停用站', r, 409, 4009)
    ctx.expect('订单仍 IN_USE', 'IN_USE', await stat(ctx, S.u1.token, S.o4))
  }, { endpoint: 'POST /api/v1/orders/{orderNo}/return' })

  c('API-订单-24', '申报归还：归还站点不存在 → 3002（404）', async (ctx) => {
    const r = await send(ctx, 'POST', `/orders/${S.o4}/return`, { token: S.u1.token, body: { returnStationId: 999999999 } })
    expectErr(ctx, '站点不存在', r, 404, 3002)
  }, { endpoint: 'POST /api/v1/orders/{orderNo}/return' })

  c('API-订单-25', '申报归还：PENDING_USE 订单（未启用，并发用例中取得的订单）→ 4005（409）', async (ctx) => {
    ctx.expectTrue('存在 PENDING_USE 订单（API-订单-10 成功取袋）', Boolean(S.burstOrder))
    const r = await send(ctx, 'POST', `/orders/${S.burstOrder}/return`, { token: S.u2.token, body: { returnStationId: world.east.id } })
    expectErr(ctx, '未启用即归还', r, 409, 4005)
    ctx.expect('订单仍 PENDING_USE', 'PENDING_USE', await stat(ctx, S.u2.token, S.burstOrder))
  }, { endpoint: 'POST /api/v1/orders/{orderNo}/return' })

  c('API-订单-26', '我的订单：分页结构、holdingCount（PENDING_USE/IN_USE/RETURNING）、pageSize=101 → 3001', async (ctx) => {
    const r = await send(ctx, 'GET', '/orders/mine', { token: S.u1.token, query: { pageNum: 1, pageSize: 10 } })
    expectOk(ctx, '我的订单', r)
    ctx.expectTrue('分页字段齐全', ['records', 'total', 'pageNum', 'pageSize', 'holdingCount'].every((k) => k in (r.data ?? {})))
    ctx.expect('在持 = 3（o1 RETURNING、o2 IN_USE、o4 IN_USE）', 3, r.data?.holdingCount)
    const big = await send(ctx, 'GET', '/orders/mine', { token: S.u1.token, query: { pageNum: 1, pageSize: 101 } })
    expectErr(ctx, 'pageSize 越界', big, 400, 3001)
  }, { endpoint: 'GET /api/v1/orders/mine' })

  c('API-订单-27', '我的订单：status / orderType 筛选生效', async (ctx) => {
    const a = await send(ctx, 'GET', '/orders/mine', { token: S.u1.token, query: { status: 'CANCELLED', pageNum: 1, pageSize: 50 } })
    expectOk(ctx, '按状态', a)
    ctx.expect('CANCELLED 结果仅撤回单', true, (a.data?.records ?? []).every((x) => x.status === 'CANCELLED') && (a.data?.records ?? []).some((x) => x.orderNo === S.o3))
    const b = await send(ctx, 'GET', '/orders/mine', { token: S.u1.token, query: { orderType: 'SEND', pageNum: 1, pageSize: 50 } })
    expectOk(ctx, '按类型', b)
    ctx.expect('SEND 结果全部为 SEND', true, (b.data?.records ?? []).every((x) => x.orderType === 'SEND') && (b.data?.records ?? []).some((x) => x.orderNo === S.o2))
  }, { endpoint: 'GET /api/v1/orders/mine' })

  c('API-订单-27b', '我的订单：orderNo / bagCode 筛选生效（OrderQuery 声明的字段）', async (ctx) => {
    const a = await send(ctx, 'GET', '/orders/mine', { token: S.u1.token, query: { orderNo: S.o2, pageNum: 1, pageSize: 50 } })
    expectOk(ctx, '按单号', a)
    ctx.expect('按 orderNo 仅返回该订单', 1, a.data?.total)
    const b = await send(ctx, 'GET', '/orders/mine', { token: S.u1.token, query: { bagCode: pick(0), pageNum: 1, pageSize: 50 } })
    expectOk(ctx, '按袋码', b)
    ctx.expect('按 bagCode 仅返回该袋的订单', true, (b.data?.records ?? []).length >= 1 && (b.data?.records ?? []).every((x) => x.bagCode === pick(0)))
  }, { endpoint: 'GET /api/v1/orders/mine' })

  c('API-订单-28', '订单详情（本人）：状态、时间线含 BORROW / START_USE / DECLARE_RETURN', async (ctx) => {
    const r = await send(ctx, 'GET', `/orders/${S.o1}`, { token: S.u1.token })
    expectOk(ctx, '详情', r)
    const events = (r.data?.timeline ?? []).map((x) => x.event)
    for (const ev of ['BORROW', 'START_USE', 'DECLARE_RETURN']) ctx.expectTrue(`时间线含 ${ev}`, events.includes(ev))
  }, { endpoint: 'GET /api/v1/orders/{orderNo}' })

  c('API-订单-29', '订单详情：他人（乙）→ 2002（403）', async (ctx) => {
    const r = await send(ctx, 'GET', `/orders/${S.o1}`, { token: S.u2.token })
    expectErr(ctx, '越权详情', r, 403, 2002)
  }, { endpoint: 'GET /api/v1/orders/{orderNo}' })

  c('API-订单-30', '订单详情：平台可查；东区（借出站）相关站管可查；无关站管（站点 C）→ 2002', async (ctx) => {
    const p = await send(ctx, 'GET', `/orders/${S.o2}`, { token: P() })
    expectOk(ctx, '平台', p)
    const e = await send(ctx, 'GET', `/orders/${S.o2}`, { token: E() })
    expectOk(ctx, '东区站管（借出站）', e)
    const x = await send(ctx, 'GET', `/orders/${S.o1}`, { token: world.stationC.admin.token })
    expectErr(ctx, '无关站管', x, 403, 2002)
  }, { endpoint: 'GET /api/v1/orders/{orderNo}' })

  c('API-订单-31', '订单详情：西区站管（申报归还站）可查 RETURNING 订单', async (ctx) => {
    const r = await send(ctx, 'GET', `/orders/${S.o1}`, { token: world.westAdmin.token })
    expectOk(ctx, '西区站管', r)
    ctx.expect('状态 RETURNING', 'RETURNING', r.data?.order?.status)
  }, { endpoint: 'GET /api/v1/orders/{orderNo}' })

  c('API-订单-32', '订单查询（平台）：orderNo / status / orderType 筛选逐项生效', async (ctx) => {
    const a = await send(ctx, 'GET', '/orders', { token: P(), query: { orderNo: S.o2, pageNum: 1, pageSize: 10 } })
    expectOk(ctx, '按单号', a)
    ctx.expect('按单号精确 1 条', 1, a.data?.total)
    const b = await send(ctx, 'GET', '/orders', { token: P(), query: { status: 'RETURNING', pageNum: 1, pageSize: 100 } })
    ctx.expect('按状态：全部 RETURNING', true, (b.data?.records ?? []).every((x) => x.status === 'RETURNING'))
    ctx.expectTrue('按状态：包含 o1', (b.data?.records ?? []).some((x) => x.orderNo === S.o1))
    const cc = await send(ctx, 'GET', '/orders', { token: P(), query: { orderType: 'SEND', pageNum: 1, pageSize: 100 } })
    ctx.expect('按类型：全部 SEND', true, (cc.data?.records ?? []).every((x) => x.orderType === 'SEND'))
  }, { endpoint: 'GET /api/v1/orders' })

  c('API-订单-33', '订单查询（平台）：bagCode / stationId / 时间窗口筛选生效', async (ctx) => {
    const a = await send(ctx, 'GET', '/orders', { token: P(), query: { bagCode: pick(1), pageNum: 1, pageSize: 10 } })
    ctx.expect('按袋码精确 1 条（o2）', 1, a.data?.total)
    const b = await send(ctx, 'GET', '/orders', { token: P(), query: { stationId: world.west.id, pageNum: 1, pageSize: 100 } })
    ctx.expectTrue('按站点（ST002 相关）包含 o1（归还站）', (b.data?.records ?? []).some((x) => x.orderNo === S.o1))
    const now = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 19)
    const past = new Date(Date.now() - 3600e3 + 8 * 3600e3).toISOString().slice(0, 19)
    const later = new Date(Date.now() + 3600e3 + 8 * 3600e3).toISOString().slice(0, 19)
    const c1 = await send(ctx, 'GET', '/orders', { token: P(), query: { beginTime: past, endTime: later, orderNo: S.o1, pageNum: 1, pageSize: 10 } })
    ctx.expect('时间窗口（近 1 小时）包含本轮订单', 1, c1.data?.total)
    const c2 = await send(ctx, 'GET', '/orders', { token: P(), query: { beginTime: '2099-01-01T00:00:00', endTime: '2099-12-31T23:59:59', pageNum: 1, pageSize: 10 } })
    ctx.expect('未来窗口无记录', 0, c2.data?.total)
  }, { endpoint: 'GET /api/v1/orders' })

  c('API-订单-34', '订单查询（平台）：overdue 筛选可用（逾期为标记字段；本轮订单均未标记）', async (ctx) => {
    const t1 = await send(ctx, 'GET', '/orders', { token: P(), query: { overdue: true, pageNum: 1, pageSize: 100 } })
    expectOk(ctx, '逾期=true', t1)
    ctx.expect('逾期结果全部 overdueFlag=true', true, (t1.data?.records ?? []).every((x) => x.overdueFlag === true))
    ctx.expect('本轮订单未被标记（定时任务未触发）', false, (t1.data?.records ?? []).some((x) => x.orderNo === S.o1))
    const t2 = await send(ctx, 'GET', '/orders', { token: P(), query: { overdue: false, orderNo: S.o1, pageNum: 1, pageSize: 10 } })
    ctx.expect('逾期=false 含本轮订单', 1, t2.data?.total)
  }, { endpoint: 'GET /api/v1/orders' })

  c('API-订单-35', '订单查询：pageSize=101 → 3001；用户令牌 → 2001', async (ctx) => {
    const a = await send(ctx, 'GET', '/orders', { token: P(), query: { pageNum: 1, pageSize: 101 } })
    expectErr(ctx, 'pageSize 越界', a, 400, 3001)
    const b = await send(ctx, 'GET', '/orders', { token: S.u1.token, query: { pageNum: 1, pageSize: 10 } })
    expectErr(ctx, '用户查全量订单', b, 403, 2001)
  }, { endpoint: 'GET /api/v1/orders' })

  c('API-订单-36', '订单查询（站管）：仅本站相关订单（借出/归还/回收站任一为本站）', async (ctx) => {
    const r = await send(ctx, 'GET', '/orders', { token: E(), query: { pageNum: 1, pageSize: 100 } })
    expectOk(ctx, '东区站管', r)
    const ok = (r.data?.records ?? []).every((x) => [x.borrowStationId, x.returnStationId, x.recycleStationId].includes(world.east.id))
    ctx.expect('全部与东区相关', true, ok)
    ctx.expectTrue('包含 o2（借出站为东区）', (r.data?.records ?? []).some((x) => x.orderNo === S.o2))
  }, { endpoint: 'GET /api/v1/orders' })

  c('API-订单-37', '确认遗失（T16）：未满 C-04（14 天）→ 4010（409）', async (ctx) => {
    const r = await send(ctx, 'POST', `/orders/${S.o1}/lost`, { token: P(), body: { reason: '接口测试：未到时限' } })
    expectErr(ctx, '未到时限', r, 409, 4010)
  }, { endpoint: 'POST /api/v1/orders/{orderNo}/lost' })

  c('API-订单-38', '确认遗失：原因为空 → 3001；站管令牌 → 2001', async (ctx) => {
    const a = await send(ctx, 'POST', `/orders/${S.o1}/lost`, { token: P(), body: { reason: '' } })
    expectErr(ctx, '原因为空', a, 400, 3001)
    const b = await send(ctx, 'POST', `/orders/${S.o1}/lost`, { token: E(), body: { reason: '越权' } })
    expectErr(ctx, '站管确认遗失', b, 403, 2001)
  }, { endpoint: 'POST /api/v1/orders/{orderNo}/lost' })

  c('API-订单-39', '确认遗失成功（夹具：本轮订单 o2 取袋时间回拨 15 天，满足 C-04）', async (ctx) => {
    backdateOrderBorrowed(S.o2, 15)
    const r = await send(ctx, 'POST', `/orders/${S.o2}/lost`, { token: P(), body: { reason: '接口测试：用户未归还' } })
    expectOk(ctx, '确认遗失', r)
    const det = await send(ctx, 'GET', `/orders/${S.o2}`, { token: P() })
    ctx.expect('订单 LOST', 'LOST', det.data?.order?.status)
    ctx.expectTrue('记录遗失时间', Boolean(det.data?.order?.lostAt))
    ctx.expect('责任说明写入 lostReason', true, String(det.data?.order?.lostReason ?? '').includes('接口测试：用户未归还'))
    ctx.expect('袋 LOST', 'LOST', await bagStatus(ctx, P(), pick(1)))
  }, { endpoint: ['POST /api/v1/orders/{orderNo}/lost', 'GET /api/v1/orders/{orderNo}'] })

  c('API-订单-40', '确认遗失：订单已结束（已取消）→ 4005（409）', async (ctx) => {
    const r = await send(ctx, 'POST', `/orders/${S.o3}/lost`, { token: P(), body: { reason: '已取消的订单' } })
    expectErr(ctx, '非在持订单', r, 409, 4005)
  }, { endpoint: 'POST /api/v1/orders/{orderNo}/lost' })

  c('API-订单-41', '并发 4002 观测记录：burst 结果（来自 API-订单-10）', async (ctx) => {
    ctx.expectTrue('burst 已执行（至少返回 5 个结果）', (S.burstCodes ?? []).length === 5)
    world.observed = world.observed ?? {}
    world.observed.burstCodes = S.burstCodes
    world.observed.saw4002 = Boolean(S.burstSaw4002)
    if (!S.burstSaw4002) {
      (world.notCovered ??= []).push({ code: '4002', reason: `本轮 5 路并发同袋取袋未复现 4002（返回 ${JSON.stringify(S.burstCodes)}）；4002 为提交窗口竞态，接口回归不保证复现，由集成测试覆盖。` })
    }
  }, { endpoint: 'POST /api/v1/orders' })

  c('API-订单-42', 'Redis 库存闸门（4003 + 即时对账）：Redis 置 0 → 扫 IDLE 袋返回 4003，袋不变，随后 Redis 对账回 DB 计数', async (ctx) => {
    const key = `sems:stock:${world.east.id}`
    S.u3 = await newUser(ctx, { nickname: '闸门用户' })
    await redisCli(['SET', key, '0'])
    ctx.record({ request: { method: 'REDIS', url: `SET ${key} 0`, headers: {}, body: undefined }, status: 0, body: { note: '夹具：置 Redis 库存键为 0，模拟漂移' } })
    const r = await borrowBag(ctx, S.u3, pick(7), 'PICKUP')
    expectErr(ctx, 'Redis 闸门为 0', r, 409, 4003)
    ctx.expect('袋仍 IDLE', 'IDLE', await bagStatus(ctx, P(), pick(7)))
    await sleep(3000)
    const dbIdle = Number(query(`SELECT COUNT(*) FROM bag WHERE station_id=${Number(world.east.id)} AND status='IDLE'`)[0][0])
    const redisVal = Number(await redisCli(['GET', key]))
    ctx.expect('即时对账后 Redis 等于 DB IDLE 计数', dbIdle, redisVal)
  }, { endpoint: 'POST /api/v1/orders' })

  c('API-订单-43', '一致性：本模块末尾 u1 在持订单 = 2（o1 RETURNING、o4 IN_USE），与数据库一致', async (ctx) => {
    const mine = await send(ctx, 'GET', '/orders/mine', { token: S.u1.token, query: { pageNum: 1, pageSize: 10 } })
    const dbCount = Number(query(`SELECT COUNT(*) FROM bag_order WHERE user_id=${Number(S.u1.id)} AND status IN ('PENDING_USE','IN_USE','RETURNING')`)[0][0])
    ctx.expect('接口 holdingCount 与数据库一致', dbCount, mine.data?.holdingCount)
    ctx.expect('数量为 2', 2, dbCount)
  }, { endpoint: 'GET /api/v1/orders/mine' })
}
