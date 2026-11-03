// 12-审计：审计日志查询（平台）。验证：安全事件 DENIED 固定、登录失败可追溯、口令与手机号脱敏（SDS 9.x / 基线 10）。
// 审计写入为有界线程池异步写，断言前轮询等待（最多约 15 秒）。
import { sleep } from '../lib/env.mjs'
import { send, expectErr, expectOk } from './_common.mjs'

const DENIED_CODES = [1001, 2001, 2002, 4001]
const PLAIN_PHONE = /1[3-9]\d{9}/

export default async function (t) {
  const { case: c, world } = t
  const P = () => world.platform.token
  const since = new Date(world.startedAt - 60e3 + 8 * 3600e3).toISOString().slice(0, 19)
  const until = new Date(Date.now() + 10 * 60e3 + 8 * 3600e3).toISOString().slice(0, 19)

  async function pollUntil(ctx, query, predicate) {
    let r
    for (let i = 0; i < 8; i++) {
      r = await send(ctx, 'GET', '/audit-logs', { token: P(), query: { ...query, pageNum: 1, pageSize: 100 } })
      if (predicate(r)) return r
      await sleep(2000)
    }
    return r
  }

  c('API-审计-01', '审计日志（平台）：字段齐全；结果取值仅 SUCCESS/FAIL/DENIED', async (ctx) => {
    const r = await pollUntil(ctx, { beginTime: since, endTime: until }, (x) => (x.data?.total ?? 0) > 0)
    expectOk(ctx, '审计查询', r)
    ctx.expectTrue('有记录', (r.data?.total ?? 0) > 0)
    // 为空的字段（如匿名登录失败的 userId/role、无入参的 paramsMasked）按 JSON 约定省略，此处只核对必有字段
    const fields = ['id', 'module', 'action', 'result', 'httpMethod', 'requestUri', 'ip', 'costMs', 'createdAt']
    ctx.expect('首条记录含必有字段', true, fields.every((f) => f in (r.data?.records?.[0] ?? {})))
    ctx.expect('结果取值合法', true, (r.data?.records ?? []).every((x) => ['SUCCESS', 'FAIL', 'DENIED'].includes(x.result)))
  }, { endpoint: 'GET /api/v1/audit-logs' })

  c('API-审计-02', '安全事件 DENIED：本轮的 1001/2001/2002/4001 均以 result=DENIED 落审计（基线 7）；DENIED 行的错误码均为业务码', async (ctx) => {
    // 审计表由本机各测试线的后端实例共享（同库），此处只断言"本轮必然发生的拒绝"存在，并核对错误码形态；
    // 其他线产生的 DENIED 行（如 /ws 的 1005）不计入本线断言。
    const r = await pollUntil(ctx, { result: 'DENIED', beginTime: since, endTime: until }, (x) => (x.data?.total ?? 0) > 0)
    expectOk(ctx, 'DENIED 查询', r)
    const rows = []
    for (let p = 1; p <= 5; p++) {
      const page = await send(ctx, 'GET', '/audit-logs', { token: P(), query: { result: 'DENIED', beginTime: since, endTime: until, pageNum: p, pageSize: 100 } })
      rows.push(...(page.data?.records ?? []))
      if ((page.data?.records ?? []).length < 100) break
    }
    const codes = new Set(rows.map((x) => x.errorCode))
    for (const code of DENIED_CODES) ctx.expectTrue(`存在 ${code} 的 DENIED 审计`, codes.has(code))
    ctx.expect('DENIED 行的错误码均为业务码（1000~4999）', true, rows.every((x) => x.errorCode >= 1000 && x.errorCode < 5000))
  }, { endpoint: 'GET /api/v1/audit-logs' })

  c('API-审计-03', '登录失败可追溯：module=AUTH、action=LOGIN、result=FAIL 含 1002/1004/1005', async (ctx) => {
    const r = await pollUntil(ctx, { module: 'AUTH', action: 'LOGIN', result: 'FAIL', beginTime: since, endTime: until }, (x) => (x.data?.total ?? 0) > 0)
    expectOk(ctx, '登录失败审计', r)
    const codes = new Set((r.data?.records ?? []).map((x) => x.errorCode))
    ctx.expectTrue('含 1002（密码错误）', codes.has(1002))
    ctx.expectTrue('含 1004（验证码错误）', codes.has(1004))
    ctx.expectTrue('含 1005（禁用账号登录）', codes.has(1005))
    ctx.expect('模块全部为 AUTH', true, (r.data?.records ?? []).every((x) => x.module === 'AUTH'))
  }, { endpoint: 'GET /api/v1/audit-logs' })

  c('API-审计-04', '脱敏：登录审计的入参不含明文口令；target 不含完整手机号', async (ctx) => {
    const r = await pollUntil(ctx, { module: 'AUTH', action: 'LOGIN', result: 'FAIL', beginTime: since, endTime: until }, (x) => (x.data?.total ?? 0) > 0)
    expectOk(ctx, '登录失败审计', r)
    const rows = r.data?.records ?? []
    ctx.expect('入参不含明文口令 Wrong12345', true, rows.every((x) => !String(x.paramsMasked ?? '').includes('Wrong12345')))
    ctx.expect('target 不含完整手机号', true, rows.every((x) => !PLAIN_PHONE.test(String(x.target ?? ''))))
  }, { endpoint: 'GET /api/v1/audit-logs' })

  c('API-审计-05', '筛选生效：module=AUTH 全部为 AUTH；userId 筛选仅该用户；pageSize=101 → 3001', async (ctx) => {
    const a = await send(ctx, 'GET', '/audit-logs', { token: P(), query: { module: 'AUTH', beginTime: since, endTime: until, pageNum: 1, pageSize: 20 } })
    expectOk(ctx, '按模块', a)
    ctx.expect('全部 AUTH', true, (a.data?.records ?? []).every((x) => x.module === 'AUTH'))
    const uid = world.platform.id
    const b = await send(ctx, 'GET', '/audit-logs', { token: P(), query: { userId: uid, beginTime: since, endTime: until, pageNum: 1, pageSize: 20 } })
    expectOk(ctx, '按用户', b)
    ctx.expect('全部为平台管理员操作', true, (b.data?.records ?? []).every((x) => x.userId === uid))
    const big = await send(ctx, 'GET', '/audit-logs', { token: P(), query: { pageNum: 1, pageSize: 101 } })
    expectErr(ctx, 'pageSize 越界', big, 400, 3001)
  }, { endpoint: 'GET /api/v1/audit-logs' })

  c('API-审计-06', '审计日志：站管令牌 → 2001（403）', async (ctx) => {
    const r = await send(ctx, 'GET', '/audit-logs', { token: world.eastAdmin.token, query: { pageNum: 1, pageSize: 10 } })
    expectErr(ctx, '站管查审计', r, 403, 2001)
  }, { endpoint: 'GET /api/v1/audit-logs' })
}
