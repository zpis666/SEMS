// 10-流水：出入库流水（来自 bag_transfer_log，仅方向 IN/OUT；CREATE/REPAIR 等 NONE 不入流水）及筛选、数据范围。
import { makeIdleBags, send, makeBagCode, yymmNow, expectErr, expectOk, bagStatus } from './_common.mjs'

export default async function (t) {
  const { case: c, world } = t
  const S = {}
  const P = () => world.platform.token
  const E = () => world.eastAdmin.token
  const past = () => new Date(Date.now() - 3600e3 + 8 * 3600e3).toISOString().slice(0, 19)
  const later = () => new Date(Date.now() + 3600e3 + 8 * 3600e3).toISOString().slice(0, 19)

  c('API-流水-01', '准备：东区建档入库 1 只（S）并报废 → 流水含 STOCK_IN（IN）与 SCRAP（OUT），不含 CREATE', async (ctx) => {
    S.x = (await makeIdleBags(ctx, { token: P() }, world.eastAdmin, world.east.id, 'S', 1))[0]
    const sc = await send(ctx, 'POST', `/bags/${S.x}/scrap`, { token: E(), body: { reason: '流水用例报废' } })
    expectOk(ctx, '报废', sc)
    ctx.expect('袋 SCRAPPED', 'SCRAPPED', await bagStatus(ctx, P(), S.x))
  }, { endpoint: ['POST /api/v1/bags/batch', 'POST /api/v1/bags/stock-in', 'POST /api/v1/bags/{bagCode}/scrap'] })

  c('API-流水-02', '出入库流水（平台）：袋码筛选 → 2 条（STOCK_IN IN、SCRAP OUT），CREATE 不计入', async (ctx) => {
    const r = await send(ctx, 'GET', '/stock-records', { token: P(), query: { bagCode: S.x, pageNum: 1, pageSize: 20 } })
    expectOk(ctx, '流水', r)
    ctx.expect('2 条', 2, r.data?.total)
    const ev = (r.data?.records ?? []).map((x) => `${x.event}:${x.direction}`).sort()
    ctx.expect('事件与方向', ['SCRAP:OUT', 'STOCK_IN:IN'], ev)
    ctx.expect('全部方向为 IN/OUT（不含 NONE）', true, (r.data?.records ?? []).every((x) => x.direction === 'IN' || x.direction === 'OUT'))
  }, { endpoint: 'GET /api/v1/stock-records' })

  c('API-流水-03', '出入库流水：方向筛选 IN / OUT 生效；方向 NONE 无流水', async (ctx) => {
    const a = await send(ctx, 'GET', '/stock-records', { token: P(), query: { bagCode: S.x, direction: 'IN', pageNum: 1, pageSize: 20 } })
    ctx.expect('IN：仅 STOCK_IN', ['STOCK_IN'], (a.data?.records ?? []).map((x) => x.event))
    const b = await send(ctx, 'GET', '/stock-records', { token: P(), query: { bagCode: S.x, direction: 'OUT', pageNum: 1, pageSize: 20 } })
    ctx.expect('OUT：仅 SCRAP', ['SCRAP'], (b.data?.records ?? []).map((x) => x.event))
    // 基线 4.3：出入库流水仅含方向 IN/OUT；筛选 NONE 应被 DTO 拒绝（3001），而 OpenAPI 枚举仍列出 NONE（见发现）
    const n = await send(ctx, 'GET', '/stock-records', { token: P(), query: { direction: 'NONE', pageNum: 1, pageSize: 20 } })
    expectErr(ctx, 'NONE 方向', n, 400, 3001)
  }, { endpoint: 'GET /api/v1/stock-records' })

  c('API-流水-04', '出入库流水：事件 event 筛选生效（SCRAP）；时间窗口筛选生效', async (ctx) => {
    const a = await send(ctx, 'GET', '/stock-records', { token: P(), query: { event: 'SCRAP', bagCode: S.x, pageNum: 1, pageSize: 20 } })
    ctx.expect('按事件 SCRAP：1 条', 1, a.data?.total)
    const b = await send(ctx, 'GET', '/stock-records', { token: P(), query: { beginTime: past(), endTime: later(), bagCode: S.x, pageNum: 1, pageSize: 20 } })
    ctx.expect('时间窗口含 2 条', 2, b.data?.total)
    const f = await send(ctx, 'GET', '/stock-records', { token: P(), query: { beginTime: '2099-01-01T00:00:00', endTime: '2099-12-31T23:59:59', bagCode: S.x, pageNum: 1, pageSize: 20 } })
    ctx.expect('未来窗口 0 条', 0, f.data?.total)
  }, { endpoint: 'GET /api/v1/stock-records' })

  c('API-流水-05', '出入库流水：站点筛选生效（东区全部属于东区）', async (ctx) => {
    const r = await send(ctx, 'GET', '/stock-records', { token: P(), query: { stationId: world.east.id, bagCode: S.x, pageNum: 1, pageSize: 20 } })
    expectOk(ctx, '按站点', r)
    ctx.expect('2 条', 2, r.data?.total)
    ctx.expect('全部东区', true, (r.data?.records ?? []).every((x) => x.stationId === world.east.id))
    const w = await send(ctx, 'GET', '/stock-records', { token: P(), query: { stationId: world.west.id, bagCode: S.x, pageNum: 1, pageSize: 20 } })
    ctx.expect('西区站点筛选 0 条', 0, w.data?.total)
  }, { endpoint: 'GET /api/v1/stock-records' })

  c('API-流水-06', '出入库流水：pageSize=101 → 3001；用户令牌 → 2001；站管传他站 stationId 不返回他站数据', async (ctx) => {
    const a = await send(ctx, 'GET', '/stock-records', { token: P(), query: { pageNum: 1, pageSize: 101 } })
    expectErr(ctx, 'pageSize 越界', a, 400, 3001)
    const b = await send(ctx, 'GET', '/stock-records', { token: world.demo.token, query: { pageNum: 1, pageSize: 10 } })
    expectErr(ctx, '用户查流水', b, 403, 2001)
    const cc = await send(ctx, 'GET', '/stock-records', { token: world.westAdmin.token, query: { stationId: world.east.id, bagCode: S.x, pageNum: 1, pageSize: 20 } })
    expectOk(ctx, '西区站管带东区 stationId', cc)
    ctx.expect('不返回东区流水', 0, (cc.data?.records ?? []).filter((x) => x.stationId === world.east.id).length)
  }, { endpoint: 'GET /api/v1/stock-records' })
}
