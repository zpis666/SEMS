// 08-盘点：提交盘点（站管，逐袋比对账面 IDLE）→ 差异结果（盘亏 missing / 盘盈 extra），盘点不改任何袋状态；
// 记录查询与数据范围。使用站点 C（本轮独占，IDLE 基准为 API-准备-08 的 4 只）。
import { query } from './_db.mjs'
import { bagInfo, bagStatus, expectErr, expectOk, makeBagCode, makeIdleBags, send, sendCreate, stationInv, traceOf, yymmNow } from './_common.mjs'

const IC_RE = /^IC\d{12}$/

export default async function (t) {
  const { case: c, world } = t
  const S = {}
  const P = () => world.platform.token
  const C = () => world.stationC.admin.token
  const idleDb = (stationId) => Number(query(`SELECT COUNT(*) FROM bag WHERE station_id=${Number(stationId)} AND status='IDLE'`)[0][0])

  c('API-盘点-01', '盘点（全部一致）：扫描站点 C 全部 IDLE 袋 → 账面 = 实盘，无差异', async (ctx) => {
    const r = await sendCreate(ctx, '/inventory-checks', { token: C(), body: { bagCodes: world.stationC.idle, remark: '接口测试：全部一致' } })
    expectOk(ctx, '盘点', r)
    ctx.expectTrue('盘点单号 IC+yyyyMMdd+4 位', IC_RE.test(r.data?.checkNo ?? ''))
    ctx.expect('账面数 = 数据库 IDLE 计数', idleDb(world.stationC.id), r.data?.bookCount)
    ctx.expect('实盘数 = 4', 4, r.data?.actualCount)
    ctx.expect('差异数 = 0', 0, r.data?.diffCount)
    ctx.expect('盘亏为空', [], r.data?.diff?.missing ?? null)
    ctx.expect('盘盈为空', [], r.data?.diff?.extra ?? null)
    S.check1 = r.data.checkNo
  }, { endpoint: 'POST /api/v1/inventory-checks' })

  c('API-盘点-02', '盘点（盘亏）：少扫一只 → missing 列出该袋；该袋状态仍 IDLE（盘点不自动改状态）', async (ctx) => {
    const missingCode = world.stationC.idle[3]
    const before = await bagStatus(ctx, P(), missingCode)
    const r = await sendCreate(ctx, '/inventory-checks', { token: C(), body: { bagCodes: world.stationC.idle.slice(0, 3), remark: '接口测试：盘亏' } })
    expectOk(ctx, '盘点', r)
    ctx.expect('实盘数 = 3', 3, r.data?.actualCount)
    ctx.expect('盘亏清单含缺失袋', true, (r.data?.diff?.missing ?? []).some((x) => x.bagCode === missingCode))
    ctx.expect('差异数 = 1', 1, r.data?.diffCount)
    ctx.expect('缺失袋状态不变', before, await bagStatus(ctx, P(), missingCode))
  }, { endpoint: 'POST /api/v1/inventory-checks' })

  c('API-盘点-03', '盘点（盘盈）：多扫一只非本站 IDLE 袋（东区）→ extra 列出该袋及其状态/站点；该袋不改动', async (ctx) => {
    const x = await makeIdleBags(ctx, { token: P() }, world.eastAdmin, world.east.id, 'M', 1)
    S.extra = x[0]
    const r = await sendCreate(ctx, '/inventory-checks', { token: C(), body: { bagCodes: [...world.stationC.idle, S.extra], remark: '接口测试：盘盈' } })
    expectOk(ctx, '盘点', r)
    const hit = (r.data?.diff?.extra ?? []).find((e) => e.bagCode === S.extra)
    ctx.expectTrue('盘盈清单含该袋', Boolean(hit))
    ctx.expect('盘盈袋状态 IDLE', 'IDLE', hit?.status)
    ctx.expect('盘盈袋所属站点为东区', world.east.id, hit?.stationId)
    ctx.expect('差异数 = 1', 1, r.data?.diffCount)
    ctx.expect('东区袋仍 IDLE 且仍属东区', 'IDLE', await bagStatus(ctx, P(), S.extra))
    ctx.expect('东区袋归属仍为东区', world.east.id, (await bagInfo(ctx, P(), S.extra)).data?.stationId)
  }, { endpoint: 'POST /api/v1/inventory-checks' })

  c('API-盘点-04', '盘点不产生流转：提交前后各袋流转日志条数不变，且站点库存不变', async (ctx) => {
    const before = await Promise.all(world.stationC.idle.map((code) => traceOf(ctx, P(), code)))
    const invBefore = await stationInv(ctx, P(), world.stationC.id)
    const r = await sendCreate(ctx, '/inventory-checks', { token: C(), body: { bagCodes: world.stationC.idle.slice(0, 2), remark: '接口测试：不改状态' } })
    expectOk(ctx, '盘点', r)
    const after = await Promise.all(world.stationC.idle.map((code) => traceOf(ctx, P(), code)))
    ctx.expect('各袋日志条数不变', before.map((x) => x.length), after.map((x) => x.length))
    const invAfter = await stationInv(ctx, P(), world.stationC.id)
    ctx.expect('可用库存不变', invBefore.available, invAfter.available)
  }, { endpoint: ['POST /api/v1/inventory-checks', 'GET /api/v1/bags/{bagCode}/trace'] })

  c('API-盘点-05', '盘点：批量超过 C-07（101 只）→ 3001（400）；袋码格式非法 → 3001（400）', async (ctx) => {
    const many = Array.from({ length: 101 }, (_, i) => `SJB-M-2611-${String(70000 + i).padStart(5, '0')}-X`)
    const a = await sendCreate(ctx, '/inventory-checks', { token: C(), body: { bagCodes: many } })
    expectErr(ctx, '101 只', a, 400, 3001)
    const b = await sendCreate(ctx, '/inventory-checks', { token: C(), body: { bagCodes: ['not-a-bag'] } })
    expectErr(ctx, '袋码格式非法', b, 400, 3001)
    const cut = makeBagCode('M', yymmNow(), 99995)
    const bad = cut.slice(0, -1) + (cut.slice(-1) === '0' ? '1' : '0')
    const d = await sendCreate(ctx, '/inventory-checks', { token: C(), body: { bagCodes: [bad] } })
    expectErr(ctx, '校验位错误（整单）', d, 400, 3001)
  }, { endpoint: 'POST /api/v1/inventory-checks' })

  c('API-盘点-06', '盘点：平台令牌 → 2001（403）', async (ctx) => {
    const a = await sendCreate(ctx, '/inventory-checks', { token: P(), body: { bagCodes: [] } })
    expectErr(ctx, '平台盘点', a, 403, 2001)
  }, { endpoint: 'POST /api/v1/inventory-checks' })

  c('API-盘点-07', '盘点记录查询：stationId 筛选生效；含差异详情与账面/实盘/差异数；分页', async (ctx) => {
    const r = await send(ctx, 'GET', '/inventory-checks', { token: P(), query: { stationId: world.stationC.id, pageNum: 1, pageSize: 10 } })
    expectOk(ctx, '按站点', r)
    ctx.expectTrue('至少 4 条本轮盘点', (r.data?.total ?? 0) >= 4)
    ctx.expect('全部属于站点 C', true, (r.data?.records ?? []).every((x) => x.stationId === world.stationC.id))
    const rec = (r.data?.records ?? []).find((x) => x.checkNo === S.check1)
    ctx.expect('首次盘点记录差异 0', 0, rec?.diffCount)
    const withDiff = (r.data?.records ?? []).find((x) => (x.diff?.extra ?? []).some((e) => e.bagCode === S.extra))
    ctx.expectTrue('盘盈记录含 extra 明细', Boolean(withDiff))
    const big = await send(ctx, 'GET', '/inventory-checks', { token: P(), query: { pageNum: 1, pageSize: 101 } })
    expectErr(ctx, 'pageSize 越界', big, 400, 3001)
  }, { endpoint: 'GET /api/v1/inventory-checks' })

  c('API-盘点-08', '盘点记录查询：站管仅见本站；东区站管查站点 C → 收敛为本站（不泄露 C 的记录）；用户 → 2001', async (ctx) => {
    const own = await send(ctx, 'GET', '/inventory-checks', { token: world.westAdmin.token, query: { pageNum: 1, pageSize: 100 } })
    expectOk(ctx, '西区站管查询', own)
    ctx.expect('西区站管结果不含站点 C 的盘点', false, (own.data?.records ?? []).some((x) => x.stationId === world.stationC.id))
    const other = await send(ctx, 'GET', '/inventory-checks', { token: world.eastAdmin.token, query: { stationId: world.stationC.id, pageNum: 1, pageSize: 100 } })
    expectOk(ctx, '东区站管带 C 的 stationId', other)
    ctx.expect('返回记录不含站点 C（数据不越权）', false, (other.data?.records ?? []).some((x) => x.stationId === world.stationC.id))
    world.observed = world.observed ?? {}
    world.observed.inventoryCheckScope = '站管传他站 stationId：HTTP 200，结果收敛为本站（未返回 2002）'
    const u = await send(ctx, 'GET', '/inventory-checks', { token: world.demo.token, query: { pageNum: 1, pageSize: 10 } })
    expectErr(ctx, '用户查盘点', u, 403, 2001)
  }, { endpoint: 'GET /api/v1/inventory-checks' })
}
