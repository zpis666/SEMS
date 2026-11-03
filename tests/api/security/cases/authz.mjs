// ST-01 垂直越权（role-matrix.json 的 57 端点 × 4 身份）与 ST-02 水平越权。
// 矩阵请求一律使用空体 {} 或不存在的资源（3001/3002 之前不会改动数据）；越权判定应在参数校验之前完成。
// 审计核对：审计库由 8080/8082/8083 三个实例共用，GET /audit-logs 返回全库记录。因此拒绝审计按本线账号 userId 精确匹配
// （恰好 1 条），匿名拒绝（无 userId）只能在本次请求前后 3 秒窗口内按端点+码匹配（至少 1 条）。
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'
import { rq, nonexistentBag, auditRows, waitAudit } from './context.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
export const MATRIX = JSON.parse(readFileSync(join(HERE, '..', 'role-matrix.json'), 'utf8'))
const NO_ID = '987654321'
const NO_ORDER = 'OD000000000000NOPE'

// 审计标记：请求前记录审计表当前最大 id（GET /audit-logs 按 id 降序）。之后只统计 id 大于标记的新记录，
// 不依赖秒级时间戳（整段矩阵可能在 3 秒内完成，时间窗会串入前序记录）。
export async function auditMark(w) {
  const r = await rq('GET', '/audit-logs', { token: w.plat.token, query: { pageNum: 1, pageSize: 1 } })
  return r.data?.records?.[0]?.id ?? 0
}

// 断言一次拒绝（1001/2001/2002）在审计库中有对应 DENIED 记录（id > mark）。
// 匿名（无 userId）的 1001：必须有 user_id 为空的记录；若只有 user_id 非空的同端点记录，即为"归属错误"（见 README 发现）。
export async function expectDenied(ctx, w, d, mark) {
  const sameKey = (x) => x.id > mark && x.errorCode === d.code && x.httpMethod === d.method && x.requestUri?.split('?')[0] === d.uri
  if (d.userId === null) {
    const all = await waitAudit(async () => (await auditRows({ token: w.plat.token, result: 'DENIED', pages: 3 })).filter(sameKey), 1, 4000)
    const nullRows = all.filter((x) => x.userId == null)
    const wrong = all.filter((x) => x.userId != null).map((x) => x.userId)
    ctx.expectTrue(`DENIED 审计 ${d.code} ${d.method} ${d.uri}（匿名，user_id 为空 ≥1 条；实际 空 ${nullRows.length} 条，非空 ${wrong.length} 条${wrong.length ? `，user_id=${[...new Set(wrong)].join('/')}` : ''}）`, nullRows.length >= 1)
    return
  }
  const rows = await waitAudit(async () => (await auditRows({
    token: w.plat.token, result: 'DENIED', userId: d.userId, pages: 3,
  })).filter(sameKey), 1, 4000)
  ctx.expectTrue(`DENIED 审计 ${d.code} ${d.method} ${d.uri}（本账号 ${d.userId}，新增恰好 1 条，实际 ${rows.length}）`, rows.length === 1)
}

export async function run(rec, w) {
  const tok = { ANON: undefined, USER: w.userM.token, STATION_ADMIN: w.staffA.token, PLATFORM_ADMIN: w.plat.token }
  const uid = { ANON: null, USER: w.userM.id, STATION_ADMIN: w.staffA.id, PLATFORM_ADMIN: w.plat.id }
  const bag = nonexistentBag()
  const matrix = []

  // ---------- ST-01：57 端点 × 4 身份 ----------
  for (const row of MATRIX.rows) {
    const path = row.path.replace('{id}', NO_ID).replace('{bagCode}', bag).replace('{orderNo}', NO_ORDER)
    const uri = row.root ? row.path : `/api/v1${path}`
    const cells = {}
    await rec.runCase(`ST-01-${row.id}`, `${row.method} ${row.path}（${row.desc}；基线角色：${row.baseline}）`, async (ctx) => {
      for (const ident of MATRIX.identities) {
        const allowed = row.public || row.allow.includes(ident)
        const kind = row.public ? 'ok' : ident === 'ANON' ? 'unauth' : allowed ? 'ok' : 'forbid'
        if (row.coveredBy && allowed) { cells[ident] = `由 ${row.coveredBy} 覆盖`; continue }
        const body = row.method === 'GET' || row.noBody ? undefined : {}
        const t0 = await auditMark(w)
        const r = await ctx.send(rq, row.method, path, { token: tok[ident], body, query: row.query, root: row.root })
        const pass = kind === 'ok'
          ? r.status > 0 && r.code !== 1001 && r.code !== 2001
          : kind === 'unauth' ? r.status === 401 && r.code === 1001 : r.status === 403 && r.code === 2001
        ctx.expectTrue(`${ident} 期望 ${kind}：HTTP ${r.status} / code ${r.code}`, pass)
        cells[ident] = `${r.status}/${r.code}${pass ? '' : ' 不符'}`
        if (r.code === 1001 || r.code === 2001) await expectDenied(ctx, w, { userId: uid[ident], code: r.code, method: row.method, uri }, t0)
      }
    }, { endpoint: `${row.method} ${row.path}` })
    matrix.push({ id: row.id, method: row.method, path: row.path, desc: row.desc, baseline: row.baseline, allow: row.allow, cells })
  }

  // ST-01 补充：站管调用平台动作、平台调用实物接口（矩阵已覆盖，此处单列并核对审计）
  await rec.runCase('ST-01-S01', '站管调用平台动作（建站/建档/调拨）与平台调用实物接口（入库/回收）', async (ctx) => {
    const cases = [
      ['建站', 'POST', '/stations', w.staffA.token, w.staffA.id],
      ['建档', 'POST', '/bags/batch', w.staffA.token, w.staffA.id],
      ['调拨', 'POST', '/allocations', w.staffA.token, w.staffA.id],
      ['平台回收', 'POST', '/recycles', w.plat.token, w.plat.id],
      ['平台入库', 'POST', '/bags/stock-in', w.plat.token, w.plat.id],
    ]
    for (const [n, method, path, token, userId] of cases) {
      const t0 = await auditMark(w)
      const r = await ctx.send(rq, method, path, { token, body: {} })
      ctx.expect(`${n}：期望 2001（403）`, { code: 2001, status: 403 }, { code: r.code, status: r.status })
      if (r.code === 2001) await expectDenied(ctx, w, { userId, code: 2001, method, uri: `/api/v1${path}` }, t0)
    }
  }, { endpoint: ['POST /stations', 'POST /bags/batch', 'POST /allocations', 'POST /recycles', 'POST /bags/stock-in'] })

  // ---------- ST-02：水平越权（用户 A/B、站管 A、站 B 资源） ----------
  const orderUri = `/api/v1/orders/${w.orderNoA}`
  await rec.runCase('ST-02-01', '用户 B 查看用户 A 的订单详情 → 2002', async (ctx) => {
    const t0 = await auditMark(w)
    const r = await ctx.send(rq, 'GET', `/orders/${w.orderNoA}`, { token: w.userB.token })
    ctx.expect('HTTP 403 / code 2002', { status: 403, code: 2002 }, { status: r.status, code: r.code })
    await expectDenied(ctx, w, { userId: w.userB.id, code: 2002, method: 'GET', uri: orderUri }, t0)
  }, { endpoint: 'GET /orders/{orderNo}' })

  await rec.runCase('ST-02-02', '用户 B 撤回用户 A 的订单 → 2002', async (ctx) => {
    const t0 = await auditMark(w)
    const r = await ctx.send(rq, 'POST', `/orders/${w.orderNoA}/cancel`, { token: w.userB.token })
    ctx.expect('HTTP 403 / code 2002', { status: 403, code: 2002 }, { status: r.status, code: r.code })
    await expectDenied(ctx, w, { userId: w.userB.id, code: 2002, method: 'POST', uri: `${orderUri}/cancel` }, t0)
  }, { endpoint: 'POST /orders/{orderNo}/cancel' })

  await rec.runCase('ST-02-03', '用户 B 启用登记用户 A 的订单（表单合法）→ 2002', async (ctx) => {
    const t0 = await auditMark(w)
    const body = { pickupCodes: 'A1,B2', parcelCount: 1, expressCompany: 'SF', trackingNo: 'SEC20261103', recipientName: 'sec', recipientPhone: '13900000000' }
    const r = await ctx.send(rq, 'POST', `/orders/${w.orderNoA}/start`, { token: w.userB.token, body })
    ctx.expect('HTTP 403 / code 2002', { status: 403, code: 2002 }, { status: r.status, code: r.code })
    await expectDenied(ctx, w, { userId: w.userB.id, code: 2002, method: 'POST', uri: `${orderUri}/start` }, t0)
  }, { endpoint: 'POST /orders/{orderNo}/start' })

  await rec.runCase('ST-02-04', '用户 B 申报归还用户 A 的订单（表单合法）→ 2002', async (ctx) => {
    const t0 = await auditMark(w)
    const r = await ctx.send(rq, 'POST', `/orders/${w.orderNoA}/return`, { token: w.userB.token, body: { returnStationId: w.stC.id } })
    ctx.expect('HTTP 403 / code 2002', { status: 403, code: 2002 }, { status: r.status, code: r.code })
    await expectDenied(ctx, w, { userId: w.userB.id, code: 2002, method: 'POST', uri: `${orderUri}/return` }, t0)
  }, { endpoint: 'POST /orders/{orderNo}/return' })

  await rec.runCase('ST-02-05', '用户 B 的订单列表不含用户 A 的订单', async (ctx) => {
    const r = await ctx.send(rq, 'GET', '/orders/mine', { token: w.userB.token, query: { pageNum: 1, pageSize: 100 } })
    ctx.expect('code 0', 0, r.code)
    ctx.expect('列表不含用户 A 的订单号', false, (r.data?.records ?? []).some((x) => x.orderNo === w.orderNoA))
  }, { endpoint: 'GET /orders/mine' })

  await rec.runCase('ST-02-06', '站管 A 查看站 B 袋流转追溯 → 2002', async (ctx) => {
    const code = w.bagsB.codes[0]
    const t0 = await auditMark(w)
    const r = await ctx.send(rq, 'GET', `/bags/${code}/trace`, { token: w.staffA.token })
    ctx.expect('HTTP 403 / code 2002', { status: 403, code: 2002 }, { status: r.status, code: r.code })
    await expectDenied(ctx, w, { userId: w.staffA.id, code: 2002, method: 'GET', uri: `/api/v1/bags/${code}/trace` }, t0)
  }, { endpoint: 'GET /bags/{bagCode}/trace' })

  await rec.runCase('ST-02-07', '站管 A 下载站 B 袋二维码 → 2002', async (ctx) => {
    const code = w.bagsB.codes[0]
    const t0 = await auditMark(w)
    const r = await ctx.send(rq, 'GET', `/bags/${code}/qrcode`, { token: w.staffA.token })
    ctx.expect('HTTP 403 / code 2002', { status: 403, code: 2002 }, { status: r.status, code: r.code })
    await expectDenied(ctx, w, { userId: w.staffA.id, code: 2002, method: 'GET', uri: `/api/v1/bags/${code}/qrcode` }, t0)
  }, { endpoint: 'GET /bags/{bagCode}/qrcode' })

  // 批量接口：单袋失败不影响请求，越权体现在逐袋结果 items[].code（基线 6 批量结果信封）
  await rec.runCase('ST-02-08', '站管 A 对站 B 的袋执行入库：逐袋结果 2002（无数据权限），袋状态不变', async (ctx) => {
    const code = w.bagsB.codes[1]
    const r = await ctx.send(rq, 'POST', '/bags/stock-in', { token: w.staffA.token, body: { bagCodes: [code] } })
    const item = r.data?.items?.[0]
    ctx.expect('逐袋结果 code 2002、success=false', { code: 2002, success: false }, { code: item?.code, success: item?.success })
    const after = await ctx.send(rq, 'GET', `/bags/${code}`, { token: w.plat.token })
    ctx.expect('袋仍为 PENDING_IN', 'PENDING_IN', after.data?.status)
  }, { endpoint: 'POST /bags/stock-in' })

  await rec.runCase('ST-02-09', '站管 A 对站 B 的袋报修（袋为 PENDING_IN）→ 2002（数据权限先于状态机）', async (ctx) => {
    const t0 = await auditMark(w)
    const r = await ctx.send(rq, 'POST', `/bags/${w.bagsB.codes[0]}/repair`, { token: w.staffA.token, body: { description: 'sec-probe' } })
    ctx.expect('HTTP 403 / code 2002', { status: 403, code: 2002 }, { status: r.status, code: r.code })
    await expectDenied(ctx, w, { userId: w.staffA.id, code: 2002, method: 'POST', uri: `/api/v1/bags/${w.bagsB.codes[0]}/repair` }, t0)
  }, { endpoint: 'POST /bags/{bagCode}/repair' })

  await rec.runCase('ST-02-10', '站管 A 查看站 B 库存 → 2002', async (ctx) => {
    const t0 = await auditMark(w)
    const r = await ctx.send(rq, 'GET', `/stations/${w.stB.id}/inventory`, { token: w.staffA.token })
    ctx.expect('HTTP 403 / code 2002', { status: 403, code: 2002 }, { status: r.status, code: r.code })
    await expectDenied(ctx, w, { userId: w.staffA.id, code: 2002, method: 'GET', uri: `/api/v1/stations/${w.stB.id}/inventory` }, t0)
  }, { endpoint: 'GET /stations/{id}/inventory' })

  await rec.runCase('ST-02-11', '站管 A 传入他站 stationId 查袋台账 → 结果只含本站', async (ctx) => {
    const r = await ctx.send(rq, 'GET', '/bags', { token: w.staffA.token, query: { stationId: w.stB.id, pageNum: 1, pageSize: 100 } })
    ctx.expect('code 0', 0, r.code)
    const recs = r.data?.records ?? []
    ctx.expect('全部记录属于站 A', true, recs.length > 0 && recs.every((x) => x.stationId === w.stA.id))
    ctx.expect('不含站 B 的袋码', false, recs.some((x) => w.bagsB.codes.includes(x.bagCode)))
  }, { endpoint: 'GET /bags' })

  await rec.runCase('ST-02-12', '站管 A 查看与自己无关的调拨单（B→C）→ 2002', async (ctx) => {
    const t0 = await auditMark(w)
    const r = await ctx.send(rq, 'GET', `/allocations/${w.allocId}`, { token: w.staffA.token })
    ctx.expect('HTTP 403 / code 2002', { status: 403, code: 2002 }, { status: r.status, code: r.code })
    await expectDenied(ctx, w, { userId: w.staffA.id, code: 2002, method: 'GET', uri: `/api/v1/allocations/${w.allocId}` }, t0)
  }, { endpoint: 'GET /allocations/{id}' })

  // 基线 4.5（rc.6 裁决 D-SEC-02）：调拨出库、核收在服务层入口先校验出库站/核收站归属，整单 403/2002，不进入状态机（不得为 4001）
  await rec.runCase('ST-02-13', '站管 A 对无关调拨单出库 / 核收（袋为 PENDING_IN）→ 整单 403/2002 + DENIED 审计，袋状态不变', async (ctx) => {
    const b = w.bagsB.codes[0]
    const t0 = await auditMark(w)
    const d = await ctx.send(rq, 'POST', `/allocations/${w.allocId}/dispatch`, { token: w.staffA.token, body: { bagCodes: [b], finish: false } })
    const v = await ctx.send(rq, 'POST', `/allocations/${w.allocId}/receive`, { token: w.staffA.token, body: { bagCodes: [b] } })
    ctx.expect('出库 HTTP 403 / code 2002', { status: 403, code: 2002 }, { status: d.status, code: d.code })
    ctx.expect('核收 HTTP 403 / code 2002', { status: 403, code: 2002 }, { status: v.status, code: v.code })
    await expectDenied(ctx, w, { userId: w.staffA.id, code: 2002, method: 'POST', uri: `/api/v1/allocations/${w.allocId}/dispatch` }, t0)
    await expectDenied(ctx, w, { userId: w.staffA.id, code: 2002, method: 'POST', uri: `/api/v1/allocations/${w.allocId}/receive` }, t0)
    const after = await ctx.send(rq, 'GET', `/bags/${b}`, { token: w.plat.token })
    ctx.expect('袋状态仍为 PENDING_IN', 'PENDING_IN', after.data?.status)
  }, { endpoint: ['POST /allocations/{id}/dispatch', 'POST /allocations/{id}/receive'] })

  await rec.runCase('ST-02-14', '站管 A 的列表接口传入站 B（流水/消毒/盘点/调拨）→ 只含本站或为空', async (ctx) => {
    const sr = await ctx.send(rq, 'GET', '/stock-records', { token: w.staffA.token, query: { stationId: w.stB.id, pageNum: 1, pageSize: 100 } })
    const dz = await ctx.send(rq, 'GET', '/disinfections', { token: w.staffA.token, query: { stationId: w.stB.id, pageNum: 1, pageSize: 100 } })
    const ic = await ctx.send(rq, 'GET', '/inventory-checks', { token: w.staffA.token, query: { stationId: w.stB.id, pageNum: 1, pageSize: 100 } })
    const al = await ctx.send(rq, 'GET', '/allocations', { token: w.staffA.token, query: { stationId: w.stB.id, pageNum: 1, pageSize: 100 } })
    for (const [n, r] of [['出入库流水', sr], ['消毒记录', dz], ['盘点记录', ic], ['调拨单', al]]) ctx.expect(`${n} 业务码 0`, 0, r.code)
    ctx.expect('出入库流水：无站 B 记录', false, (sr.data?.records ?? []).some((x) => x.stationId === w.stB.id))
    ctx.expect('消毒记录：无站 B 记录', false, (dz.data?.records ?? []).some((x) => x.stationId === w.stB.id))
    ctx.expect('盘点记录：无站 B 记录', false, (ic.data?.records ?? []).some((x) => x.stationId === w.stB.id))
    ctx.expect('调拨单：源/目标均不为站 B', false, (al.data?.records ?? []).some((x) => x.fromStationId === w.stB.id || x.toStationId === w.stB.id))
  }, { endpoint: ['GET /stock-records', 'GET /disinfections', 'GET /inventory-checks', 'GET /allocations'] })

  await rec.runCase('ST-02-15', '站管 A 查看站 B 袋的详情 → 只返回最小字段（基线 6：袋码、规格、状态、所属站点、是否可取）', async (ctx) => {
    const r = await ctx.send(rq, 'GET', `/bags/${w.bagsB.codes[0]}`, { token: w.staffA.token })
    ctx.expect('code 0', 0, r.code)
    const minimal = new Set(['bagCode', 'spec', 'status', 'stationId', 'stationName', 'borrowable'])
    ctx.expect('多余字段（应为空）', [], Object.keys(r.data ?? {}).filter((k) => !minimal.has(k)))
  }, { endpoint: 'GET /bags/{bagCode}' })

  // 判别性用例：袋先经站 B 管理员入库为 IDLE（合法可操作状态），再由站管 A 操作——只有数据权限缺失时才会成功
  await rec.runCase('ST-02-16', '站 B 的 IDLE 袋由站管 A 调拨出库 → 不得成功（整单 403/2002），袋状态保持 IDLE', async (ctx) => {
    const b = w.bagsB.codes[1]
    const pre = await ctx.send(rq, 'POST', '/bags/stock-in', { token: w.staffB.token, body: { bagCodes: [b] } })
    ctx.expect('前置：站管 B 入库成功（IDLE）', true, pre.data?.items?.[0]?.success === true)
    const d = await ctx.send(rq, 'POST', `/allocations/${w.allocId}/dispatch`, { token: w.staffA.token, body: { bagCodes: [b], finish: false } })
    ctx.expect('站管 A 出库该袋：HTTP 403 / code 2002', { status: 403, code: 2002 }, { status: d.status, code: d.code })
    const after = await ctx.send(rq, 'GET', `/bags/${b}`, { token: w.plat.token })
    ctx.expect('袋状态仍为 IDLE（未被调拨出库）', 'IDLE', after.data?.status)
  }, { endpoint: ['POST /bags/stock-in', 'POST /allocations/{id}/dispatch'] })

  await rec.runCase('ST-02-17', '站 B 的 IDLE 袋由站管 A 报修 → 2002，袋状态保持 IDLE', async (ctx) => {
    const b = w.bagsB.codes[2]
    const pre = await ctx.send(rq, 'POST', '/bags/stock-in', { token: w.staffB.token, body: { bagCodes: [b] } })
    ctx.expect('前置：站管 B 入库成功（IDLE）', true, pre.data?.items?.[0]?.success === true)
    const t0 = await auditMark(w)
    const r = await ctx.send(rq, 'POST', `/bags/${b}/repair`, { token: w.staffA.token, body: { description: 'sec-probe' } })
    ctx.expect('HTTP 403 / code 2002', { status: 403, code: 2002 }, { status: r.status, code: r.code })
    await expectDenied(ctx, w, { userId: w.staffA.id, code: 2002, method: 'POST', uri: `/api/v1/bags/${b}/repair` }, t0)
    const after = await ctx.send(rq, 'GET', `/bags/${b}`, { token: w.plat.token })
    ctx.expect('袋状态仍为 IDLE', 'IDLE', after.data?.status)
  }, { endpoint: 'POST /bags/{bagCode}/repair' })

  return { matrix }
}
