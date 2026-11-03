// 13-健康：GET /api/health（匿名，根路径，不带 /api/v1 前缀）。只返回 {"status":"UP"}，不暴露版本（基线 10）。
import { expectErr, expectOk, send } from './_common.mjs'

export default async function (t) {
  const { case: c } = t

  c('API-健康-01', '健康检查：匿名 200，响应体恰为 {"status":"UP"}（不暴露版本）', async (ctx) => {
    const r = await send(ctx, 'GET', '/api/health', { root: true })
    expectOk(ctx, '健康检查', r)
    ctx.expect('响应体仅含 status 字段', ['status'], Object.keys(r.body ?? {}))
    ctx.expect('status = UP', 'UP', r.body?.status)
  }, { endpoint: 'GET /api/health' })

  c('API-健康-02', '健康检查：带无效令牌仍放行（匿名接口）', async (ctx) => {
    const r = await send(ctx, 'GET', '/api/health', { root: true, token: 'invalid.token.value' })
    expectOk(ctx, '健康检查（带无效令牌）', r)
  }, { endpoint: 'GET /api/health' })

  c('API-健康-03', '不存在的路由 → 不返回业务数据（404，且不含堆栈）', async (ctx) => {
    const r = await send(ctx, 'GET', '/no-such-endpoint', {})
    ctx.expect('HTTP 404', 404, r.status)
    ctx.expectTrue('响应不含 stackTrace / trace 字段', !JSON.stringify(r.body ?? '').includes('stackTrace') && !JSON.stringify(r.body ?? '').includes('\tat '))
  }, { endpoint: undefined })

  // 健康检查无 4xx 路径（匿名、无入参）：以不支持的方法作为失败路径核对。实测 400/3001，基线未规定 405（见发现 D-T1-06）
  c('API-健康-04', '健康检查：不支持的方法（POST）→ 不返回 200，业务码 3001（400）', async (ctx) => {
    const r = await send(ctx, 'POST', '/api/health', { root: true })
    expectErr(ctx, 'POST /api/health', r, 400, 3001)
  }, { endpoint: 'GET /api/health' })
}
