// 07-消毒：消毒登记（T09 合格回 IDLE / T10 不合格转维修，逐袋结果，C-07）、消毒记录筛选与站管数据范围、
// 复用上限（C-06 / 4006）：经 50 轮真实"取袋→启用→归还→回收→消毒"循环触达，第 50 次消毒合格被拒后报废（T13）。
import { borrowBag, bagInfo, bagStatus, expectErr, expectOk, makeIdleBags, newUser, send, traceOf, orderOf } from './_common.mjs'

const DS_RE = /^DS\d{12}$/

export default async function (t) {
  const { case: c, world } = t
  const S = {}
  const P = () => world.platform.token
  const E = () => world.eastAdmin.token
  const W = () => world.westAdmin.token

  c('API-消毒-01', '准备 3 只 RECYCLING 袋（IDLE → 报修 T11 → 修复完成 T12 → RECYCLING）', async (ctx) => {
    S.d = await makeIdleBags(ctx, { token: P() }, world.eastAdmin, world.east.id, 'M', 3)
    for (const code of S.d) {
      const rp = await send(ctx, 'POST', `/bags/${code}/repair`, { token: E(), body: { description: '接口测试：待消毒准备' } })
      expectOk(ctx, `${code} 报修`, rp)
      const rd = await send(ctx, 'POST', `/bags/${code}/repair-complete`, { token: E(), body: { remark: '准备完成' } })
      expectOk(ctx, `${code} 修复完成`, rd)
      ctx.expect(`${code} 状态 RECYCLING`, 'RECYCLING', await bagStatus(ctx, P(), code))
    }
  }, { endpoint: ['POST /api/v1/bags/{bagCode}/repair', 'POST /api/v1/bags/{bagCode}/repair-complete'] })

  c('API-消毒-02', '消毒登记（UV）逐袋：一只合格（回 IDLE，本站库存 +1），一只不合格（REPAIRING + OPEN 维修记录）', async (ctx) => {
    const before = await send(ctx, 'GET', `/stations/${world.east.id}/inventory`, { token: P() })
    const r = await send(ctx, 'POST', '/disinfections', { token: E(), body: { method: 'UV', items: [
      { bagCode: S.d[1], result: 'PASS' },
      { bagCode: S.d[0], result: 'FAIL', defectDesc: '外壳划伤' },
    ] } })
    expectOk(ctx, '消毒登记', r)
    ctx.expectTrue('批次号 DS+yyyyMMdd+4 位', DS_RE.test(r.data?.batchNo ?? ''))
    ctx.expect('total=2', 2, r.data?.total)
    ctx.expect('success=2（两只均处理成功）', 2, r.data?.success)
    ctx.expect('failed=0', 0, r.data?.failed)
    ctx.expect('合格袋 IDLE', 'IDLE', await bagStatus(ctx, P(), S.d[1]))
    ctx.expect('不合格袋 REPAIRING', 'REPAIRING', await bagStatus(ctx, P(), S.d[0]))
    const after = await send(ctx, 'GET', `/stations/${world.east.id}/inventory`, { token: P() })
    ctx.expect('本站可用库存 +1（合格袋入库）', 1, after.data?.available - before.data?.available)
    const rec = await send(ctx, 'GET', '/maintenance-records', { token: P(), query: { bagCode: S.d[0], status: 'OPEN', pageNum: 1, pageSize: 10 } })
    ctx.expect('不合格袋生成 OPEN 维修记录', 1, rec.data?.total)
    S.batch1 = r.data.batchNo
  }, { endpoint: 'POST /api/v1/disinfections' })

  c('API-消毒-03', '消毒登记：不合格但缺陷说明为空 → 该只为 3001，其余不受影响（袋仍 RECYCLING）', async (ctx) => {
    const r = await send(ctx, 'POST', '/disinfections', { token: E(), body: { method: 'HEAT', items: [
      { bagCode: S.d[2], result: 'FAIL' },
    ] } })
    const item = r.data?.items?.[0]
    ctx.expect('逐袋结果 code = 3001', 3001, item?.code)
    ctx.expect('袋仍 RECYCLING', 'RECYCLING', await bagStatus(ctx, P(), S.d[2]))
  }, { endpoint: 'POST /api/v1/disinfections' })

  c('API-消毒-04', '消毒登记：方法非法（PLASMA）→ 3001（400）', async (ctx) => {
    const r = await send(ctx, 'POST', '/disinfections', { token: E(), body: { method: 'PLASMA', items: [{ bagCode: S.d[2], result: 'PASS' }] } })
    expectErr(ctx, '方法非法', r, 400, 3001)
  }, { endpoint: 'POST /api/v1/disinfections' })

  c('API-消毒-05', '消毒登记：非 RECYCLING 袋（REPAIRING）做合格登记 → 逐袋 4001', async (ctx) => {
    const r = await send(ctx, 'POST', '/disinfections', { token: E(), body: { method: 'UV', items: [{ bagCode: S.d[0], result: 'PASS' }] } })
    expectOk(ctx, '批量', r)
    ctx.expect('逐袋结果 code = 4001', 4001, r.data?.items?.[0]?.code)
    ctx.expect('袋仍 REPAIRING', 'REPAIRING', await bagStatus(ctx, P(), S.d[0]))
  }, { endpoint: 'POST /api/v1/disinfections' })

  c('API-消毒-06', '消毒登记：批量超过 C-07（101 只）→ 3001（400）', async (ctx) => {
    const items = Array.from({ length: 101 }, (_, i) => ({ bagCode: `SJB-L-2611-${String(80000 + i).padStart(5, '0')}-X`, result: 'PASS' }))
    const r = await send(ctx, 'POST', '/disinfections', { token: E(), body: { method: 'UV', items } })
    expectErr(ctx, '101 只', r, 400, 3001)
  }, { endpoint: 'POST /api/v1/disinfections' })

  c('API-消毒-07', '消毒登记：西区站管消毒东区袋 → 逐袋 2002（水平越权）；平台令牌 → 2001', async (ctx) => {
    const r = await send(ctx, 'POST', '/disinfections', { token: W(), body: { method: 'SPRAY', items: [{ bagCode: S.d[2], result: 'PASS' }] } })
    ctx.expect('逐袋结果 code = 2002', 2002, r.data?.items?.[0]?.code)
    ctx.expect('袋仍 RECYCLING', 'RECYCLING', await bagStatus(ctx, P(), S.d[2]))
    const p = await send(ctx, 'POST', '/disinfections', { token: P(), body: { method: 'UV', items: [{ bagCode: S.d[2], result: 'PASS' }] } })
    expectErr(ctx, '平台登记消毒', p, 403, 2001)
  }, { endpoint: 'POST /api/v1/disinfections' })

  c('API-消毒-08', '消毒记录查询：batchNo / bagCode / result / method / stationId / 时间窗口 逐项生效', async (ctx) => {
    const a = await send(ctx, 'GET', '/disinfections', { token: P(), query: { batchNo: S.batch1, pageNum: 1, pageSize: 10 } })
    expectOk(ctx, '按批次', a)
    ctx.expect('按批次 total=2', 2, a.data?.total)
    const b = await send(ctx, 'GET', '/disinfections', { token: P(), query: { bagCode: S.d[1], pageNum: 1, pageSize: 10 } })
    ctx.expect('按袋码：结果 PASS', 'PASS', b.data?.records?.[0]?.result)
    const c2 = await send(ctx, 'GET', '/disinfections', { token: P(), query: { result: 'FAIL', batchNo: S.batch1, pageNum: 1, pageSize: 10 } })
    ctx.expect('按结果 FAIL：仅不合格袋', S.d[0], c2.data?.records?.[0]?.bagCode)
    ctx.expect('按结果 FAIL：1 条', 1, c2.data?.total)
    const d = await send(ctx, 'GET', '/disinfections', { token: P(), query: { method: 'UV', batchNo: S.batch1, pageNum: 1, pageSize: 10 } })
    ctx.expect('按方法 UV：全部 UV', true, (d.data?.records ?? []).every((x) => x.method === 'UV'))
    const e = await send(ctx, 'GET', '/disinfections', { token: P(), query: { stationId: world.east.id, batchNo: S.batch1, pageNum: 1, pageSize: 10 } })
    ctx.expect('按站点：全部东区', true, (e.data?.records ?? []).every((x) => x.stationId === world.east.id))
    const now = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 19)
    const past = new Date(Date.now() - 3600e3 + 8 * 3600e3).toISOString().slice(0, 19)
    const later = new Date(Date.now() + 3600e3 + 8 * 3600e3).toISOString().slice(0, 19)
    const f = await send(ctx, 'GET', '/disinfections', { token: P(), query: { beginTime: past, endTime: later, batchNo: S.batch1, pageNum: 1, pageSize: 10 } })
    ctx.expect('时间窗口（近 1 小时）含本批次 2 条', 2, f.data?.total)
  }, { endpoint: 'GET /api/v1/disinfections' })

  c('API-消毒-09', '消毒记录：pageSize=101 → 3001；用户令牌 → 2001；站管查他站记录数据范围', async (ctx) => {
    const a = await send(ctx, 'GET', '/disinfections', { token: P(), query: { pageNum: 1, pageSize: 101 } })
    expectErr(ctx, 'pageSize 越界', a, 400, 3001)
    const u = await send(ctx, 'GET', '/disinfections', { token: (await newUser(ctx, { nickname: '消毒查询用户' })).token, query: { pageNum: 1, pageSize: 10 } })
    expectErr(ctx, '用户查消毒记录', u, 403, 2001)
    const w = await send(ctx, 'GET', '/disinfections', { token: W(), query: { stationId: world.east.id, pageNum: 1, pageSize: 100 } })
    expectOk(ctx, '西区站管带东区 stationId', w)
    ctx.expect('返回记录全部属于西区（不泄露东区数据）', true, (w.data?.records ?? []).every((x) => x.stationId === world.west.id))
  }, { endpoint: 'GET /api/v1/disinfections' })

  c('API-消毒-10', '复用上限（C-06 / 4006）：一只袋 50 轮真实循环（取袋→启用→归还→回收→消毒合格）；第 50 次消毒合格 → 4006', async (ctx) => {
    S.cyc = await makeIdleBags(ctx, { token: P() }, world.eastAdmin, world.east.id, 'L', 1)
    const code = S.cyc[0]
    const u = await newUser(ctx, { nickname: '复用循环用户' })
    const first = await bagInfo(ctx, P(), code)
    ctx.expect('起始 useCount = 0', 0, first.data?.useCount)
    ctx.expect('maxUseCount = 50（C-06）', 50, first.data?.maxUseCount)
    let failedAt = null
    for (let i = 1; i <= 50; i++) {
      const b = await borrowBag(ctx, u, code, 'PICKUP')
      if (b.code !== 0) { failedAt = { i, step: '取袋', code: b.code }; break }
      const oNo = b.data.orderNo
      const st = await send(ctx, 'POST', `/orders/${oNo}/start`, { token: u.token, body: { pickupCodes: `C${i}`, parcelCount: 1 } })
      if (st.code !== 0) { failedAt = { i, step: '启用', code: st.code }; break }
      const rt = await send(ctx, 'POST', `/orders/${oNo}/return`, { token: u.token, body: { returnStationId: world.east.id } })
      if (rt.code !== 0) { failedAt = { i, step: '归还', code: rt.code }; break }
      const rc = await send(ctx, 'POST', '/recycles', { token: E(), body: { bagCodes: [code] } })
      if (rc.code !== 0) { failedAt = { i, step: '回收', code: rc.code }; break }
      const ds = await send(ctx, 'POST', '/disinfections', { token: E(), body: { method: 'UV', items: [{ bagCode: code, result: 'PASS' }] } })
      const item = ds.data?.items?.[0]
      if (i < 50) {
        if (item?.code !== 0 && item?.code !== undefined) { failedAt = { i, step: '消毒合格', code: item.code }; break }
      } else {
        ctx.expect('第 50 次消毒合格 → 4006', 4006, item?.code)
      }
    }
    ctx.expect('50 轮执行无中断（第 1~49 轮消毒合格，第 50 轮按上限拒绝）', null, failedAt === null ? null : failedAt)
    const after = await bagInfo(ctx, P(), code)
    ctx.expect('复用次数 useCount = 50', 50, after.data?.useCount)
    ctx.expect('第 50 轮后袋仍 RECYCLING（须报废）', 'RECYCLING', after.data?.status)
    S.cycCode = code
  }, { endpoint: ['POST /api/v1/bags/batch', 'POST /api/v1/orders', 'POST /api/v1/orders/{orderNo}/start', 'POST /api/v1/orders/{orderNo}/return', 'POST /api/v1/recycles', 'POST /api/v1/disinfections'] })

  c('API-消毒-11', '报废（T13）：复用已达上限的 RECYCLING 袋 → SCRAPPED', async (ctx) => {
    const r = await send(ctx, 'POST', `/bags/${S.cycCode}/scrap`, { token: E(), body: { reason: '复用次数已达上限' } })
    expectOk(ctx, '报废', r)
    ctx.expect('状态 SCRAPPED', 'SCRAPPED', await bagStatus(ctx, P(), S.cycCode))
    const tr = await traceOf(ctx, P(), S.cycCode)
    ctx.expect('流转日志含 DISINFECT_PASS（前 49 次）', 49, tr.filter((x) => x.event === 'DISINFECT_PASS').length)
  }, { endpoint: 'POST /api/v1/bags/{bagCode}/scrap' })
}
