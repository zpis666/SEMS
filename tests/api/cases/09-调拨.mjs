// 09-调拨：创建（C-?/4009）、出库 T14（分次、finish、4008）、核收 T15、在途遗失 T17（C-05 72 小时，夹具回拨明细出库时间）、
// 取消、列表与详情的数据权限。
import { query, backdateShipped } from './_db.mjs'
import { bagStatus, bagInfo, expectErr, expectOk, makeIdleBags, send, sendCreate, stationInv, traceOf } from './_common.mjs'

const AL_RE = /^AL\d{12}$/

export default async function (t) {
  const { case: c, world } = t
  const S = {}
  const P = () => world.platform.token
  const E = () => world.eastAdmin.token
  const W = () => world.westAdmin.token

  c('API-调拨-01', '建立袋池：东区建档入库 4 只（L）', async (ctx) => {
    S.bags = await makeIdleBags(ctx, { token: P() }, world.eastAdmin, world.east.id, 'L', 4)
    ctx.expect('4 只 IDLE 袋', 4, S.bags.length)
  }, { endpoint: ['POST /api/v1/bags/batch', 'POST /api/v1/bags/stock-in'] })

  c('API-调拨-02', '创建调拨单（东区 → 西区，计划 3）：CREATED，无出库', async (ctx) => {
    const r = await sendCreate(ctx, '/allocations', { token: P(), body: { fromStationId: world.east.id, toStationId: world.west.id, plannedCount: 3, remark: '接口测试调拨' } })
    expectOk(ctx, '创建', r)
    ctx.expectTrue('调拨单号 AL+yyyyMMdd+4 位', AL_RE.test(r.data?.allocationNo ?? ''))
    ctx.expect('状态 CREATED', 'CREATED', r.data?.status)
    ctx.expect('计划 3', 3, r.data?.plannedCount)
    ctx.expect('已出库 0', 0, r.data?.shippedCount)
    ctx.expect('出库未完成', false, r.data?.dispatchFinished)
    S.a1 = r.data.id
    S.a1No = r.data.allocationNo
  }, { endpoint: 'POST /api/v1/allocations' })

  c('API-调拨-03', '创建调拨单：源站与目标站相同 → 3001（400）', async (ctx) => {
    const r = await sendCreate(ctx, '/allocations', { token: P(), body: { fromStationId: world.east.id, toStationId: world.east.id, plannedCount: 1 } })
    expectErr(ctx, '同站调拨', r, 400, 3001)
  }, { endpoint: 'POST /api/v1/allocations' })

  c('API-调拨-04', '创建调拨单：目标站已停用（站点 D）→ 4009（409）', async (ctx) => {
    const r = await sendCreate(ctx, '/allocations', { token: P(), body: { fromStationId: world.east.id, toStationId: world.stationD.id, plannedCount: 1 } })
    expectErr(ctx, '停用站', r, 409, 4009)
  }, { endpoint: 'POST /api/v1/allocations' })

  c('API-调拨-05', '创建调拨单：站点不存在 → 3002（404）；计划数为 0 → 3001（400）', async (ctx) => {
    const a = await sendCreate(ctx, '/allocations', { token: P(), body: { fromStationId: 999999999, toStationId: world.west.id, plannedCount: 1 } })
    expectErr(ctx, '站点不存在', a, 404, 3002)
    const b = await sendCreate(ctx, '/allocations', { token: P(), body: { fromStationId: world.east.id, toStationId: world.west.id, plannedCount: 0 } })
    expectErr(ctx, '计划 0', b, 400, 3001)
  }, { endpoint: 'POST /api/v1/allocations' })

  c('API-调拨-06', '创建调拨单：站管令牌 → 2001（403）', async (ctx) => {
    const r = await sendCreate(ctx, '/allocations', { token: E(), body: { fromStationId: world.east.id, toStationId: world.west.id, plannedCount: 1 } })
    expectErr(ctx, '站管建单', r, 403, 2001)
  }, { endpoint: 'POST /api/v1/allocations' })

  c('API-调拨-07', '调拨单详情（平台）：CREATED 时明细为空', async (ctx) => {
    const r = await send(ctx, 'GET', `/allocations/${S.a1}`, { token: P() })
    expectOk(ctx, '详情', r)
    ctx.expect('单号一致', S.a1No, r.data?.order?.allocationNo)
    ctx.expect('明细为空', 0, r.data?.items?.length)
  }, { endpoint: 'GET /api/v1/allocations/{id}' })

  // 基线 4.5（rc.6 裁决 D-SEC-02）：调拨出库、核收在服务层入口先校验调拨单的出库站/核收站归属，整单 2002（403），不逐袋
  c('API-调拨-08', '出库（T14）：非源站站管（西区）→ 整单 2002（403），袋不被处理', async (ctx) => {
    const r = await send(ctx, 'POST', `/allocations/${S.a1}/dispatch`, { token: W(), body: { bagCodes: [S.bags[0]] } })
    expectErr(ctx, '他站出库', r, 403, 2002)
    ctx.expect('袋仍 IDLE（未出库）', 'IDLE', await bagStatus(ctx, P(), S.bags[0]))
  }, { endpoint: 'POST /api/v1/allocations/{id}/dispatch' })

  c('API-调拨-09', '出库（T14，分次）：源站出库 E1、E2 → IN_TRANSIT，两只 TRANSFERRING，源站库存 −2', async (ctx) => {
    const before = (await stationInv(ctx, P(), world.east.id)).available
    const r = await send(ctx, 'POST', `/allocations/${S.a1}/dispatch`, { token: E(), body: { bagCodes: [S.bags[0], S.bags[1]] } })
    expectOk(ctx, '出库', r)
    ctx.expect('批次 success=2', 2, r.data?.success)
    const d = await send(ctx, 'GET', `/allocations/${S.a1}`, { token: P() })
    ctx.expect('调拨单 IN_TRANSIT', 'IN_TRANSIT', d.data?.order?.status)
    ctx.expect('已出库 2', 2, d.data?.order?.shippedCount)
    ctx.expect('袋 1 TRANSFERRING', 'TRANSFERRING', await bagStatus(ctx, P(), S.bags[0]))
    ctx.expect('袋 2 TRANSFERRING', 'TRANSFERRING', await bagStatus(ctx, P(), S.bags[1]))
    const after = (await stationInv(ctx, P(), world.east.id)).available
    ctx.expect('东区可用库存 −2', -2, after - before)
  }, { endpoint: 'POST /api/v1/allocations/{id}/dispatch' })

  c('API-调拨-10', '出库：同一袋重复出库 → 逐袋 4001；合格项仍出库（E3）', async (ctx) => {
    const r = await send(ctx, 'POST', `/allocations/${S.a1}/dispatch`, { token: E(), body: { bagCodes: [S.bags[0], S.bags[2]] } })
    expectOk(ctx, '批量出库', r)
    ctx.expect('重复袋 → 4001', 4001, r.data?.items?.[0]?.code)
    ctx.expect('合格袋成功', true, r.data?.items?.[1]?.success)
    ctx.expect('袋 3 TRANSFERRING', 'TRANSFERRING', await bagStatus(ctx, P(), S.bags[2]))
  }, { endpoint: 'POST /api/v1/allocations/{id}/dispatch' })

  c('API-调拨-11', '出库：已达计划数（3/3）后继续出库 → 4008（409）', async (ctx) => {
    const r = await send(ctx, 'POST', `/allocations/${S.a1}/dispatch`, { token: E(), body: { bagCodes: [S.bags[3]] } })
    expectOk(ctx, '批量', r)
    ctx.expect('超计划 → 4008', 4008, r.data?.items?.[0]?.code)
    ctx.expect('袋 4 仍 IDLE', 'IDLE', await bagStatus(ctx, P(), S.bags[3]))
  }, { endpoint: 'POST /api/v1/allocations/{id}/dispatch' })

  c('API-调拨-12', '出库完成（finish=true）→ dispatch_finished=1；其后再出库 → 4008', async (ctx) => {
    const f = await send(ctx, 'POST', `/allocations/${S.a1}/dispatch`, { token: E(), body: { bagCodes: [], finish: true } })
    expectOk(ctx, '点出库完成', f)
    const d = await send(ctx, 'GET', `/allocations/${S.a1}`, { token: P() })
    ctx.expect('出库完成标记 true', true, d.data?.order?.dispatchFinished)
    const r = await send(ctx, 'POST', `/allocations/${S.a1}/dispatch`, { token: E(), body: { bagCodes: [S.bags[3]] } })
    ctx.expect('出库完成后再出库 → 4008', 4008, r.data?.items?.[0]?.code ?? r.code)
  }, { endpoint: 'POST /api/v1/allocations/{id}/dispatch' })

  c('API-调拨-13', '核收（T15）：目标站（西区）核收 E1、E2 → IDLE 归西区，明细 RECEIVED，西区库存 +2', async (ctx) => {
    const before = (await stationInv(ctx, P(), world.west.id)).available
    const r = await send(ctx, 'POST', `/allocations/${S.a1}/receive`, { token: W(), body: { bagCodes: [S.bags[0], S.bags[1]] } })
    expectOk(ctx, '核收', r)
    ctx.expect('袋 1 IDLE', 'IDLE', await bagStatus(ctx, P(), S.bags[0]))
    ctx.expect('袋 1 归属西区', world.west.id, (await bagInfo(ctx, P(), S.bags[0])).data?.stationId)
    const d = await send(ctx, 'GET', `/allocations/${S.a1}`, { token: P() })
    ctx.expect('已核收 2', 2, d.data?.order?.receivedCount)
    const rec = (d.data?.items ?? []).filter((x) => x.status === 'RECEIVED').length
    ctx.expect('明细 RECEIVED = 2', 2, rec)
    const after = (await stationInv(ctx, P(), world.west.id)).available
    ctx.expect('西区可用库存 +2', 2, after - before)
    const tr = await traceOf(ctx, P(), S.bags[0])
    ctx.expectTrue('流转含 TRANSFER_IN', tr.some((x) => x.event === 'TRANSFER_IN'))
  }, { endpoint: 'POST /api/v1/allocations/{id}/receive' })

  c('API-调拨-14', '核收：源站管理员核收 → 整单 2002（403）；未出库的袋核收 → 逐袋 4001', async (ctx) => {
    const a = await send(ctx, 'POST', `/allocations/${S.a1}/receive`, { token: E(), body: { bagCodes: [S.bags[2]] } })
    expectErr(ctx, '源站核收（源站不是目标站）', a, 403, 2002)
    ctx.expect('袋仍 TRANSFERRING', 'TRANSFERRING', await bagStatus(ctx, P(), S.bags[2]))
    const b = await send(ctx, 'POST', `/allocations/${S.a1}/receive`, { token: W(), body: { bagCodes: [S.bags[3]] } })
    ctx.expect('未出库的 IDLE 袋核收 → 4001（4.3 未登记组合先于明细校验）', 4001, b.data?.items?.[0]?.code)
  }, { endpoint: 'POST /api/v1/allocations/{id}/receive' })

  c('API-调拨-15', '在途遗失（T17）：未满 C-05（72 小时）→ 逐袋 4010', async (ctx) => {
    const r = await send(ctx, 'POST', `/allocations/${S.a1}/lost`, { token: P(), body: { bagCodes: [S.bags[2]] } })
    expectOk(ctx, '在途遗失（未满时限）', r)
    ctx.expect('逐袋结果 4010', 4010, r.data?.items?.[0]?.code)
    ctx.expect('袋仍 TRANSFERRING', 'TRANSFERRING', await bagStatus(ctx, P(), S.bags[2]))
  }, { endpoint: 'POST /api/v1/allocations/{id}/lost' })

  c('API-调拨-16', '在途遗失成功（夹具：袋 3 出库时间回拨 73 小时，满足 C-05）→ 袋 LOST，调拨单 COMPLETED', async (ctx) => {
    backdateShipped(S.a1No, S.bags[2], 73)
    const r = await send(ctx, 'POST', `/allocations/${S.a1}/lost`, { token: P(), body: { bagCodes: [S.bags[2]] } })
    expectOk(ctx, '在途遗失', r)
    ctx.expect('袋 LOST', 'LOST', await bagStatus(ctx, P(), S.bags[2]))
    const d = await send(ctx, 'GET', `/allocations/${S.a1}`, { token: P() })
    ctx.expect('调拨单 COMPLETED（全部明细 RECEIVED/LOST 且已点出库完成）', 'COMPLETED', d.data?.order?.status)
    const det = (d.data?.items ?? []).find((x) => x.bagCode === S.bags[2])
    ctx.expect('明细 LOST', 'LOST', det?.status)
  }, { endpoint: 'POST /api/v1/allocations/{id}/lost' })

  c('API-调拨-17', '在途遗失：站管令牌 → 2001（403）', async (ctx) => {
    const r = await send(ctx, 'POST', `/allocations/${S.a1}/lost`, { token: E(), body: { bagCodes: [S.bags[1]] } })
    expectErr(ctx, '站管确认遗失', r, 403, 2001)
  }, { endpoint: 'POST /api/v1/allocations/{id}/lost' })

  c('API-调拨-18', '取消调拨：已有明细的单 → 4008（409）', async (ctx) => {
    const r = await send(ctx, 'POST', `/allocations/${S.a1}/cancel`, { token: P() })
    expectErr(ctx, '已出库不可取消', r, 409, 4008)
  }, { endpoint: 'POST /api/v1/allocations/{id}/cancel' })

  c('API-调拨-19', '取消调拨：CREATED 且无明细 → CANCELLED；站管令牌取消 → 2001', async (ctx) => {
    const cr = await sendCreate(ctx, '/allocations', { token: P(), body: { fromStationId: world.east.id, toStationId: world.west.id, plannedCount: 1, remark: '待取消' } })
    expectOk(ctx, '创建', cr)
    S.a2 = cr.data.id
    const bad = await send(ctx, 'POST', `/allocations/${S.a2}/cancel`, { token: E() })
    expectErr(ctx, '站管取消', bad, 403, 2001)
    const r = await send(ctx, 'POST', `/allocations/${S.a2}/cancel`, { token: P() })
    expectOk(ctx, '取消', r)
    const d = await send(ctx, 'GET', `/allocations/${S.a2}`, { token: P() })
    ctx.expect('状态 CANCELLED', 'CANCELLED', d.data?.order?.status)
  }, { endpoint: 'POST /api/v1/allocations/{id}/cancel' })

  c('API-调拨-20', '调拨列表（平台）：status / stationId 筛选生效；pageSize=101 → 3001', async (ctx) => {
    const a = await send(ctx, 'GET', '/allocations', { token: P(), query: { status: 'COMPLETED', pageNum: 1, pageSize: 50 } })
    expectOk(ctx, '按状态', a)
    ctx.expect('COMPLETED 全部为 COMPLETED', true, (a.data?.records ?? []).every((x) => x.status === 'COMPLETED'))
    ctx.expectTrue('包含 A1', (a.data?.records ?? []).some((x) => x.id === S.a1))
    const b = await send(ctx, 'GET', '/allocations', { token: P(), query: { status: 'CANCELLED', pageNum: 1, pageSize: 50 } })
    ctx.expectTrue('CANCELLED 包含 A2', (b.data?.records ?? []).some((x) => x.id === S.a2))
    const cc = await send(ctx, 'GET', '/allocations', { token: P(), query: { stationId: world.west.id, pageNum: 1, pageSize: 100 } })
    ctx.expect('按站点（西区为目标）全部与西区相关', true, (cc.data?.records ?? []).every((x) => [x.fromStationId, x.toStationId].includes(world.west.id)))
    const big = await send(ctx, 'GET', '/allocations', { token: P(), query: { pageNum: 1, pageSize: 101 } })
    expectErr(ctx, 'pageSize 越界', big, 400, 3001)
  }, { endpoint: 'GET /api/v1/allocations' })

  c('API-调拨-21', '调拨列表（站管）：仅本站为源或目标；用户 → 2001', async (ctx) => {
    const r = await send(ctx, 'GET', '/allocations', { token: W(), query: { pageNum: 1, pageSize: 100 } })
    expectOk(ctx, '西区站管', r)
    ctx.expect('全部与西区相关', true, (r.data?.records ?? []).every((x) => [x.fromStationId, x.toStationId].includes(world.west.id)))
    ctx.expectTrue('包含 A1', (r.data?.records ?? []).some((x) => x.id === S.a1))
    const u = await send(ctx, 'GET', '/allocations', { token: world.demo.token, query: { pageNum: 1, pageSize: 10 } })
    expectErr(ctx, '用户查调拨', u, 403, 2001)
  }, { endpoint: 'GET /api/v1/allocations' })

  c('API-调拨-22', '调拨详情：相关站管（源站）可查；无关站管（站点 C）→ 2002（403）', async (ctx) => {
    const ok = await send(ctx, 'GET', `/allocations/${S.a1}`, { token: E() })
    expectOk(ctx, '源站站管', ok)
    const bad = await send(ctx, 'GET', `/allocations/${S.a1}`, { token: world.stationC.admin.token })
    expectErr(ctx, '无关站管', bad, 403, 2002)
  }, { endpoint: 'GET /api/v1/allocations/{id}' })

  c('API-调拨-23', '调拨明细一致性（数据库）：A1 的 shipped/received 计数与明细状态一致（INV-6）', async (ctx) => {
    const rows = query(`SELECT a.shipped_count, a.received_count, COUNT(d.id), SUM(d.status='RECEIVED'), SUM(d.status='LOST') FROM allocation_order a JOIN allocation_detail d ON d.allocation_id=a.id WHERE a.id=${Number(S.a1)} GROUP BY a.id, a.shipped_count, a.received_count`)
    const [shipped, received, detailCount, recvDetails, lostDetails] = rows[0].map(Number)
    ctx.expect('已出库数 = 明细数', detailCount, shipped)
    ctx.expect('已核收数 = RECEIVED 明细数', recvDetails, received)
    ctx.expect('LOST 明细 = 1', 1, lostDetails)
  }, { endpoint: 'GET /api/v1/allocations/{id}' })

  c('API-调拨-24', '出库 / 核收：平台令牌 → 2001（403，角色不符）', async (ctx) => {
    const a = await send(ctx, 'POST', `/allocations/${S.a1}/dispatch`, { token: P(), body: { bagCodes: [S.bags[3]] } })
    expectErr(ctx, '平台出库', a, 403, 2001)
    const b = await send(ctx, 'POST', `/allocations/${S.a1}/receive`, { token: P(), body: { bagCodes: [S.bags[3]] } })
    expectErr(ctx, '平台核收', b, 403, 2001)
  }, { endpoint: ['POST /api/v1/allocations/{id}/dispatch', 'POST /api/v1/allocations/{id}/receive'] })
}
