// 11-统计：看板 KPI、订单趋势（days：默认 30，取值 1~90，超出 3001）、库存分布、周转率（唯一定义，基线 6）。
import { makeIdleBags, send, expectErr, expectOk } from './_common.mjs'

export default async function (t) {
  const { case: c, world } = t
  const P = () => world.platform.token

  c('API-统计-01', '看板 KPI（平台）：字段齐全；袋总数随建档增长（前后增量 ≥ 本轮建档数）；状态分布之和 = 袋总数', async (ctx) => {
    const before = await send(ctx, 'GET', '/stats/overview', { token: P() })
    expectOk(ctx, 'KPI', before)
    for (const k of ['totalBags', 'statusDistribution', 'todayBorrowCount', 'holdingOrderCount', 'overdueOrderCount', 'turnover30d']) {
      ctx.expectTrue(`含字段 ${k}`, k in (before.data ?? {}))
    }
    const sum = Object.values(before.data?.statusDistribution ?? {}).reduce((s, v) => s + Number(v), 0)
    ctx.expect('状态分布之和 = 袋总数', before.data?.totalBags, sum)
    await makeIdleBags(ctx, { token: P() }, world.eastAdmin, world.east.id, 'S', 2)
    const after = await send(ctx, 'GET', '/stats/overview', { token: P() })
    ctx.expectTrue('袋总数增量 ≥ 2（他线可能并发增加）', (after.data?.totalBags ?? 0) - (before.data?.totalBags ?? 0) >= 2)
  }, { endpoint: ['GET /api/v1/stats/overview', 'POST /api/v1/bags/batch', 'POST /api/v1/bags/stock-in'] })

  c('API-统计-02', '看板 KPI：站管令牌 → 2001（403）', async (ctx) => {
    const r = await send(ctx, 'GET', '/stats/overview', { token: world.eastAdmin.token })
    expectErr(ctx, '站管看板', r, 403, 2001)
  }, { endpoint: 'GET /api/v1/stats/overview' })

  c('API-统计-03', '订单趋势：默认 days=30（C-25）→ 日期与三条序列各 30 项', async (ctx) => {
    const r = await send(ctx, 'GET', '/stats/order-trend', { token: P() })
    expectOk(ctx, '趋势', r)
    ctx.expect('dates 长度 30', 30, r.data?.dates?.length)
    ctx.expect('pickup 长度 30', 30, r.data?.pickup?.length)
    ctx.expect('send 长度 30', 30, r.data?.send?.length)
    ctx.expect('finished 长度 30', 30, r.data?.finished?.length)
  }, { endpoint: 'GET /api/v1/stats/order-trend' })

  c('API-统计-04', '订单趋势：days 取边界 1 与 90 → 长度分别为 1 与 90', async (ctx) => {
    const a = await send(ctx, 'GET', '/stats/order-trend', { token: P(), query: { days: 1 } })
    expectOk(ctx, 'days=1', a)
    ctx.expect('长度 1', 1, a.data?.dates?.length)
    const b = await send(ctx, 'GET', '/stats/order-trend', { token: P(), query: { days: 90 } })
    expectOk(ctx, 'days=90', b)
    ctx.expect('长度 90', 90, b.data?.dates?.length)
  }, { endpoint: 'GET /api/v1/stats/order-trend' })

  c('API-统计-05', '订单趋势：days=0 / 91 / 非数字 → 3001（400）', async (ctx) => {
    expectErr(ctx, 'days=0', await send(ctx, 'GET', '/stats/order-trend', { token: P(), query: { days: 0 } }), 400, 3001)
    expectErr(ctx, 'days=91', await send(ctx, 'GET', '/stats/order-trend', { token: P(), query: { days: 91 } }), 400, 3001)
    expectErr(ctx, 'days=abc', await send(ctx, 'GET', '/stats/order-trend', { token: P(), query: { days: 'abc' } }), 400, 3001)
  }, { endpoint: 'GET /api/v1/stats/order-trend' })

  c('API-统计-06', '周转率（各站）：默认 30 天；每站 turnover = finishedCount ÷ circulatingCount（分母 0 记 0）；含 ST001', async (ctx) => {
    const r = await send(ctx, 'GET', '/stats/turnover', { token: P() })
    expectOk(ctx, '周转率', r)
    ctx.expectTrue('包含 ST001', (r.data ?? []).some((x) => x.stationId === world.east.id))
    const bad = (r.data ?? []).filter((x) => {
      const expect = x.circulatingCount > 0 ? x.finishedCount / x.circulatingCount : 0
      return Math.abs(Number(x.turnover) - expect) > 0.01
    })
    ctx.expect('每站周转率与公式一致（容差 0.01）', [], bad.map((x) => x.stationId))
  }, { endpoint: 'GET /api/v1/stats/turnover' })

  c('API-统计-07', '周转率：days 边界 1 通过；0 / 91 → 3001（400）', async (ctx) => {
    expectOk(ctx, 'days=1', await send(ctx, 'GET', '/stats/turnover', { token: P(), query: { days: 1 } }))
    expectErr(ctx, 'days=0', await send(ctx, 'GET', '/stats/turnover', { token: P(), query: { days: 0 } }), 400, 3001)
    expectErr(ctx, 'days=91', await send(ctx, 'GET', '/stats/turnover', { token: P(), query: { days: 91 } }), 400, 3001)
  }, { endpoint: 'GET /api/v1/stats/turnover' })

  c('API-统计-08', '库存分布（平台）：stations 与 series 结构；每条序列长度 = 站点数；状态取自八种袋状态', async (ctx) => {
    const r = await send(ctx, 'GET', '/stats/stock-distribution', { token: P() })
    expectOk(ctx, '库存分布', r)
    const n = (r.data?.stations ?? []).length
    ctx.expectTrue('站点数 ≥ 3（ST001/ST002/C）', n >= 3)
    const allowed = ['PENDING_IN', 'IDLE', 'DELIVERING', 'RECYCLING', 'TRANSFERRING', 'REPAIRING', 'SCRAPPED', 'LOST']
    ctx.expect('序列状态均为合法袋状态', true, (r.data?.series ?? []).every((s) => allowed.includes(s.status)))
    ctx.expect('每条序列长度 = 站点数', true, (r.data?.series ?? []).every((s) => s.data?.length === n))
  }, { endpoint: 'GET /api/v1/stats/stock-distribution' })

  c('API-统计-09', '库存分布 / 周转率 / 订单趋势：站管令牌 → 2001（403）', async (ctx) => {
    expectErr(ctx, '库存分布', await send(ctx, 'GET', '/stats/stock-distribution', { token: world.eastAdmin.token }), 403, 2001)
    expectErr(ctx, '周转率', await send(ctx, 'GET', '/stats/turnover', { token: world.eastAdmin.token }), 403, 2001)
    expectErr(ctx, '趋势', await send(ctx, 'GET', '/stats/order-trend', { token: world.eastAdmin.token }), 403, 2001)
  }, { endpoint: ['GET /api/v1/stats/stock-distribution', 'GET /api/v1/stats/turnover', 'GET /api/v1/stats/order-trend'] })
}
