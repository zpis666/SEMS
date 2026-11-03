// 06-回收：单一回收入口 POST /recycles 按袋/订单状态路由 T06（已用回收，含跨站）、T07（未使用回收）、T08（丢失找回）；
// 本站待回收清单（申报归还到本站的 RETURNING 订单）。
import { backdateOrderBorrowed } from './_db.mjs'
import { expectErr, expectOk, makeBagCode, makeIdleBags, newUser, borrowBag, bagInfo, bagStatus, send, stationInv, traceOf, orderOf, yymmNow, randLetters } from './_common.mjs'

export default async function (t) {
  const { case: c, world } = t
  const S = {}
  const P = () => world.platform.token
  const E = () => world.eastAdmin.token
  const W = () => world.westAdmin.token

  const holdingOf = async (ctx, user) => {
    const r = await send(ctx, 'GET', '/orders/mine', { token: user.token, query: { pageNum: 1, pageSize: 10 } })
    return r.data?.holdingCount
  }
  const statusOf = async (ctx, token, orderNo) => (await orderOf(ctx, token, orderNo))?.order?.status

  c('API-回收-01', '建立袋池：ST001 建档入库 8 只（L）', async (ctx) => {
    S.pool = await makeIdleBags(ctx, { token: P() }, world.eastAdmin, world.east.id, 'L', 8)
    ctx.expect('袋池 8 只', 8, S.pool.length)
    S.user = await newUser(ctx, { nickname: '回收用户' })
  }, { endpoint: ['POST /api/v1/bags/batch', 'POST /api/v1/bags/stock-in'] })

  c('API-回收-02', '主链（跨站）：取袋 → 启用 → 申报归还至 ST002；西区待回收清单含该订单（手机号掩码）', async (ctx) => {
    const b = await borrowBag(ctx, S.user, S.pool[0], 'PICKUP')
    expectOk(ctx, '取袋', b)
    S.o0 = b.data.orderNo
    const st = await send(ctx, 'POST', `/orders/${S.o0}/start`, { token: S.user.token, body: { pickupCodes: 'AB12', parcelCount: 1 } })
    expectOk(ctx, '启用', st)
    const rt = await send(ctx, 'POST', `/orders/${S.o0}/return`, { token: S.user.token, body: { returnStationId: world.west.id } })
    expectOk(ctx, '申报归还（ST002）', rt)
    const pend = await send(ctx, 'GET', '/recycles/pending', { token: W() })
    expectOk(ctx, '西区待回收清单', pend)
    const hit = (pend.data ?? []).find((x) => x.orderNo === S.o0)
    ctx.expectTrue('包含本订单', Boolean(hit))
    ctx.expect('袋码一致', S.pool[0], hit?.bagCode)
    ctx.expect('订单类型 PICKUP', 'PICKUP', hit?.orderType)
    ctx.expect('用户手机号掩码', true, /^1\d{2}\*{4}\d{4}$/.test(hit?.userPhoneMask ?? ''))
  }, { endpoint: ['POST /api/v1/orders', 'POST /api/v1/orders/{orderNo}/start', 'POST /api/v1/orders/{orderNo}/return', 'GET /api/v1/recycles/pending'] })

  c('API-回收-03', '回收确认（T06，跨站：西区确认、借出自东区）：袋 RECYCLING、订单 FINISHED、站点归西区、复用次数 +1', async (ctx) => {
    const r = await send(ctx, 'POST', '/recycles', { token: W(), body: { bagCodes: [S.pool[0]], remark: '西区回收' } })
    expectOk(ctx, '回收', r)
    ctx.expect('批次 success=1', 1, r.data?.success)
    ctx.expect('袋 RECYCLING', 'RECYCLING', await bagStatus(ctx, P(), S.pool[0]))
    const b = await bagInfo(ctx, P(), S.pool[0])
    ctx.expect('袋归属 ST002（确认站）', world.west.id, b.data?.stationId)
    ctx.expect('复用次数 useCount = 1', 1, b.data?.useCount)
    const od = await orderOf(ctx, P(), S.o0)
    ctx.expect('订单 FINISHED', 'FINISHED', od.order?.status)
    ctx.expect('回收站点 ST002', world.west.id, od.order?.recycleStationId)
    const tr = await traceOf(ctx, P(), S.pool[0])
    ctx.expectTrue('流转含 RECYCLE', tr.some((x) => x.event === 'RECYCLE'))
    const pend = await send(ctx, 'GET', '/recycles/pending', { token: W() })
    ctx.expect('待回收清单已消除该订单', false, (pend.data ?? []).some((x) => x.orderNo === S.o0))
  }, { endpoint: 'POST /api/v1/recycles' })

  c('API-回收-04', '未使用回收（T07）：订单 PENDING_USE → 袋回 IDLE（归确认站）、订单 CANCELLED、复用次数不计、本站库存 +1', async (ctx) => {
    const b = await borrowBag(ctx, S.user, S.pool[1], 'PICKUP')
    expectOk(ctx, '取袋', b)
    S.oUnused = b.data.orderNo
    const before = (await stationInv(ctx, P(), world.east.id)).available
    const r = await send(ctx, 'POST', '/recycles', { token: E(), body: { bagCodes: [S.pool[1]] } })
    expectOk(ctx, '未使用回收', r)
    ctx.expect('袋 IDLE', 'IDLE', await bagStatus(ctx, P(), S.pool[1]))
    const bag = await bagInfo(ctx, P(), S.pool[1])
    ctx.expect('袋归属东区', world.east.id, bag.data?.stationId)
    ctx.expect('复用次数不计（= 0）', 0, bag.data?.useCount)
    ctx.expect('订单 CANCELLED', 'CANCELLED', await statusOf(ctx, S.user.token, S.oUnused))
    const after = (await stationInv(ctx, P(), world.east.id)).available
    ctx.expect('东区可用库存 +1', 1, after - before)
  }, { endpoint: 'POST /api/v1/recycles' })

  c('API-回收-05', '已用回收（T06，使用中直接回收）：订单 IN_USE 未申报亦可由站点回收 → FINISHED，复用次数 +1', async (ctx) => {
    const b = await borrowBag(ctx, S.user, S.pool[2], 'PICKUP')
    expectOk(ctx, '取袋', b)
    S.o2 = b.data.orderNo
    await send(ctx, 'POST', `/orders/${S.o2}/start`, { token: S.user.token, body: { pickupCodes: 'CD34', parcelCount: 2 } })
    const r = await send(ctx, 'POST', '/recycles', { token: E(), body: { bagCodes: [S.pool[2]] } })
    expectOk(ctx, '回收', r)
    ctx.expect('订单 FINISHED', 'FINISHED', await statusOf(ctx, S.user.token, S.o2))
    ctx.expect('复用次数 = 1', 1, (await bagInfo(ctx, P(), S.pool[2])).data?.useCount)
    ctx.expect('袋 RECYCLING', 'RECYCLING', await bagStatus(ctx, P(), S.pool[2]))
  }, { endpoint: 'POST /api/v1/recycles' })

  c('API-回收-06', '寄件主链（站点直投回收）：SEND 启用 → 归还至本站 ST001 → 本站回收 → RECYCLING', async (ctx) => {
    const b = await borrowBag(ctx, S.user, S.pool[3], 'SEND')
    expectOk(ctx, '取袋 SEND', b)
    S.oSend = b.data.orderNo
    const st = await send(ctx, 'POST', `/orders/${S.oSend}/start`, { token: S.user.token, body: { expressCompany: 'ZTO', trackingNo: `ZTA${randLetters(10)}`, recipientName: '王五', recipientPhone: '13700001111' } })
    expectOk(ctx, '启用 SEND', st)
    const rt = await send(ctx, 'POST', `/orders/${S.oSend}/return`, { token: S.user.token, body: { returnStationId: world.east.id } })
    expectOk(ctx, '归还至本站', rt)
    const r = await send(ctx, 'POST', '/recycles', { token: E(), body: { bagCodes: [S.pool[3]] } })
    expectOk(ctx, '本站回收', r)
    ctx.expect('订单 FINISHED', 'FINISHED', await statusOf(ctx, S.user.token, S.oSend))
    ctx.expect('袋 RECYCLING', 'RECYCLING', await bagStatus(ctx, P(), S.pool[3]))
  }, { endpoint: ['POST /api/v1/orders', 'POST /api/v1/orders/{orderNo}/start', 'POST /api/v1/orders/{orderNo}/return', 'POST /api/v1/recycles'] })

  c('API-回收-07', '批量回收（逐袋结果）：IDLE 无订单 → 4001；不存在 → 3002；合格项仍成功', async (ctx) => {
    const b = await borrowBag(ctx, S.user, S.pool[5], 'PICKUP')
    expectOk(ctx, '取袋', b)
    S.o5 = b.data.orderNo
    await send(ctx, 'POST', `/orders/${S.o5}/start`, { token: S.user.token, body: { pickupCodes: 'EF56', parcelCount: 1 } })
    const unknown = makeBagCode('S', yymmNow(), 99997)
    const r = await send(ctx, 'POST', '/recycles', { token: E(), body: { bagCodes: [S.pool[4], unknown, S.pool[5]] } })
    expectOk(ctx, '批量回收（HTTP 层成功，逐袋结果）', r)
    ctx.expect('total=3', 3, r.data?.total)
    ctx.expect('success=1', 1, r.data?.success)
    ctx.expect('failed=2', 2, r.data?.failed)
    const items = r.data?.items ?? []
    ctx.expect('IDLE 无订单 → 4001', 4001, items[0]?.code)
    ctx.expect('不存在的袋 → 3002', 3002, items[1]?.code)
    ctx.expect('合格项 success=true', true, items[2]?.success)
    ctx.expect('合格项袋 RECYCLING', 'RECYCLING', await bagStatus(ctx, P(), S.pool[5]))
    ctx.expect('IDLE 袋未被改动', 'IDLE', await bagStatus(ctx, P(), S.pool[4]))
  }, { endpoint: 'POST /api/v1/recycles' })

  // 基线 6（rc.6 裁决 D-T1-02）：袋码格式或校验位错误整单 3001（400），不处理任何一只。
  // 用 pool[4]（07 之后一直 IDLE）借出为 IN_USE，证明整单拒绝时这只本可回收的袋没有被处理；最后单独回收收尾，在持数归零。
  c('API-回收-07b', '批量回收：清单含校验位错误的袋码 → 整单 3001（400），合格袋不被处理', async (ctx) => {
    const b = await borrowBag(ctx, S.user, S.pool[4], 'PICKUP')
    expectOk(ctx, '取袋（对照用）', b)
    S.o4 = b.data.orderNo
    const st = await send(ctx, 'POST', `/orders/${S.o4}/start`, { token: S.user.token, body: { pickupCodes: 'KL12', parcelCount: 1 } })
    expectOk(ctx, '启用（订单 IN_USE）', st)
    const badCheck = makeBagCode('S', yymmNow(), 99996)
    const bad = badCheck.slice(0, -1) + (badCheck.slice(-1) === '0' ? '1' : '0')
    const r = await send(ctx, 'POST', '/recycles', { token: E(), body: { bagCodes: [bad, S.pool[4]] } })
    expectErr(ctx, '清单含校验位错误 → 整单拒绝', r, 400, 3001)
    ctx.expect('合格袋未被处理：仍 DELIVERING', 'DELIVERING', await bagStatus(ctx, P(), S.pool[4]))
    ctx.expect('订单仍 IN_USE', 'IN_USE', await statusOf(ctx, S.user.token, S.o4))
    const ok = await send(ctx, 'POST', '/recycles', { token: E(), body: { bagCodes: [S.pool[4]] } })
    expectOk(ctx, '收尾：单独回收这只袋', ok)
    ctx.expect('收尾后袋 RECYCLING', 'RECYCLING', await bagStatus(ctx, P(), S.pool[4]))
  }, { endpoint: ['POST /api/v1/recycles', 'POST /api/v1/orders', 'POST /api/v1/orders/{orderNo}/start'] })

  c('API-回收-08', '回收：批量超过 C-07（101 只）→ 3001（400）', async (ctx) => {
    const codes = Array.from({ length: 101 }, (_, i) => `SJB-L-2611-${String(90000 + i).padStart(5, '0')}-X`)
    const r = await send(ctx, 'POST', '/recycles', { token: E(), body: { bagCodes: codes } })
    expectErr(ctx, '101 只', r, 400, 3001)
  }, { endpoint: 'POST /api/v1/recycles' })

  c('API-回收-09', '回收：空清单 → 3001（400）', async (ctx) => {
    const r = await send(ctx, 'POST', '/recycles', { token: E(), body: { bagCodes: [] } })
    expectErr(ctx, '空清单', r, 400, 3001)
  }, { endpoint: 'POST /api/v1/recycles' })

  c('API-回收-10', '回收：用户令牌 → 2001（403）', async (ctx) => {
    const r = await send(ctx, 'POST', '/recycles', { token: S.user.token, body: { bagCodes: [S.pool[4]] } })
    expectErr(ctx, '用户回收', r, 403, 2001)
  }, { endpoint: 'POST /api/v1/recycles' })

  c('API-回收-11', '找回（T08）：丢失订单 → 确认站回收，袋 RECYCLING，订单保持 LOST 且备注"已找回"仅追加一次', async (ctx) => {
    const b = await borrowBag(ctx, S.user, S.pool[6], 'PICKUP')
    expectOk(ctx, '取袋', b)
    S.oLost = b.data.orderNo
    await send(ctx, 'POST', `/orders/${S.oLost}/start`, { token: S.user.token, body: { pickupCodes: 'GH78', parcelCount: 1 } })
    backdateOrderBorrowed(S.oLost, 15)
    const lost = await send(ctx, 'POST', `/orders/${S.oLost}/lost`, { token: P(), body: { reason: '接口测试：找回用例' } })
    expectOk(ctx, '确认遗失', lost)
    const found = await send(ctx, 'POST', '/recycles', { token: E(), body: { bagCodes: [S.pool[6]] } })
    expectOk(ctx, '找回回收', found)
    ctx.expect('袋 RECYCLING', 'RECYCLING', await bagStatus(ctx, P(), S.pool[6]))
    ctx.expect('袋归属东区（确认站）', world.east.id, (await bagInfo(ctx, P(), S.pool[6])).data?.stationId)
    const od = await orderOf(ctx, P(), S.oLost)
    ctx.expect('订单仍 LOST', 'LOST', od.order?.status)
    const note = String(od.order?.lostReason ?? '')
    ctx.expect('备注含"已找回"', true, note.includes('已找回'))
    ctx.expect('"已找回"仅追加一次', 1, note.split('已找回').length - 1)
  }, { endpoint: ['POST /api/v1/orders/{orderNo}/lost', 'POST /api/v1/recycles', 'GET /api/v1/orders/{orderNo}'] })

  c('API-回收-12', '找回后再次回收同袋（已是 RECYCLING）→ 逐袋 4001（批量接口 HTTP 200 + 逐袋结果）', async (ctx) => {
    const r = await send(ctx, 'POST', '/recycles', { token: E(), body: { bagCodes: [S.pool[6]] } })
    expectOk(ctx, '批量接口', r)
    ctx.expect('逐袋 4001', 4001, r.data?.items?.[0]?.code)
    ctx.expect('failed=1', 1, r.data?.failed)
  }, { endpoint: 'POST /api/v1/recycles' })

  c('API-回收-13', '待回收清单：借出→西区申报后可见；东区站管查看不含西区待办；用户令牌 → 2001', async (ctx) => {
    const b = await borrowBag(ctx, S.user, S.pool[7], 'PICKUP')
    expectOk(ctx, '取袋', b)
    S.o7 = b.data.orderNo
    await send(ctx, 'POST', `/orders/${S.o7}/start`, { token: S.user.token, body: { pickupCodes: 'IJ90', parcelCount: 1 } })
    const rt = await send(ctx, 'POST', `/orders/${S.o7}/return`, { token: S.user.token, body: { returnStationId: world.west.id } })
    expectOk(ctx, '申报归还（西区）', rt)
    const w = await send(ctx, 'GET', '/recycles/pending', { token: W() })
    ctx.expectTrue('西区清单含本订单', (w.data ?? []).some((x) => x.orderNo === S.o7))
    const e = await send(ctx, 'GET', '/recycles/pending', { token: E() })
    expectOk(ctx, '东区清单', e)
    ctx.expect('东区清单不含西区待办', false, (e.data ?? []).some((x) => x.orderNo === S.o7))
    const u = await send(ctx, 'GET', '/recycles/pending', { token: S.user.token })
    expectErr(ctx, '用户查清单', u, 403, 2001)
  }, { endpoint: ['GET /api/v1/recycles/pending', 'POST /api/v1/orders/{orderNo}/return'] })

  c('API-回收-14', '持有订单数核对：回收/撤回/遗失完成后用户在持数与数据库一致', async (ctx) => {
    const h = await holdingOf(ctx, S.user)
    ctx.expect('在持 = 1（仅 o7 RETURNING）', 1, h)
  }, { endpoint: 'GET /api/v1/orders/mine' })
}
