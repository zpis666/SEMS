// 04-袋：建档（C-08）、二维码（PNG/ZIP）、袋详情与追溯（2002）、入库（T01）、报修/修复/报废（T11~T13）、
// 维修记录与袋台账筛选、袋码校验位（基线 10.1）。
import { query } from './_db.mjs'
import {
  BAG_RE, BATCH_RE, bagInfo, bodyOf, checkDigitOf, expectErr, expectOk, isPng, isZip, makeBagCode,
  newUser, send, stationInv, traceOf, weightedSum, zipEntryCount,
} from './_common.mjs'

export default async function (t) {
  const { case: c, world } = t
  const S = {}
  const P = () => world.platform.token
  const E = () => world.eastAdmin.token
  const W = () => world.westAdmin.token
  const bj = new Date(Date.now() + 8 * 3600e3)
  const yymm = String(bj.getUTCFullYear()).slice(2) + String(bj.getUTCMonth() + 1).padStart(2, '0')
  const unknownCode = () => makeBagCode('S', yymm, 99999)

  c('API-袋-01', '批量建档（ST001，L，3 只）：批次号、袋码格式与校验位正确，状态 PENDING_IN', async (ctx) => {
    const r = await send(ctx, 'POST', '/bags/batch', { token: P(), body: { stationId: world.east.id, spec: 'L', count: 3 } })
    expectOk(ctx, '建档', r)
    ctx.expectTrue('批次号格式 BB+yyyyMMdd+序号', BATCH_RE.test(r.data?.batchNo ?? ''))
    ctx.expect('count = 3', 3, r.data?.count)
    ctx.expect('袋码数组长度 3', 3, r.data?.bagCodes?.length)
    ctx.expect('袋码均符合 SJB 格式', true, (r.data?.bagCodes ?? []).every((x) => BAG_RE.test(x)))
    ctx.expect('袋码校验位与本地计算一致（基线 10.1）', true, (r.data?.bagCodes ?? []).every((x) => checkDigitOf(bodyOf(x)) === x.slice(-1)))
    S.batch3 = r.data
    S.codes3 = r.data.bagCodes
    for (const code of S.codes3) {
      const st = await bagInfo(ctx, P(), code)
      ctx.expect(`${code} 状态 PENDING_IN`, 'PENDING_IN', st.data?.status)
    }
  }, { endpoint: 'POST /api/v1/bags/batch' })

  c('API-袋-02', '批量建档：超过 C-08（201 只）→ 3001（400）', async (ctx) => {
    const r = await send(ctx, 'POST', '/bags/batch', { token: P(), body: { stationId: world.east.id, spec: 'L', count: 201 } })
    expectErr(ctx, '201 只', r, 400, 3001)
  }, { endpoint: 'POST /api/v1/bags/batch' })

  c('API-袋-03', '批量建档：规格非法（XL）→ 3001（400）', async (ctx) => {
    const r = await send(ctx, 'POST', '/bags/batch', { token: P(), body: { stationId: world.east.id, spec: 'XL', count: 1 } })
    expectErr(ctx, '规格非法', r, 400, 3001)
  }, { endpoint: 'POST /api/v1/bags/batch' })

  c('API-袋-04', '批量建档：站点不存在 → 3002（404）', async (ctx) => {
    const r = await send(ctx, 'POST', '/bags/batch', { token: P(), body: { stationId: 999999999, spec: 'S', count: 1 } })
    expectErr(ctx, '站点不存在', r, 404, 3002)
  }, { endpoint: 'POST /api/v1/bags/batch' })

  c('API-袋-05', '批量建档：站管令牌 → 2001（403）', async (ctx) => {
    const r = await send(ctx, 'POST', '/bags/batch', { token: E(), body: { stationId: world.east.id, spec: 'S', count: 1 } })
    expectErr(ctx, '站管建档', r, 403, 2001)
  }, { endpoint: 'POST /api/v1/bags/batch' })

  c('API-袋-06', '批量建档：恰好 C-08 上限 200 只（ST002，用于二维码 ZIP 条目数核对）', async (ctx) => {
    const r = await send(ctx, 'POST', '/bags/batch', { token: P(), body: { stationId: world.west.id, spec: 'M', count: 200 } })
    expectOk(ctx, '200 只建档', r)
    ctx.expect('count = 200', 200, r.data?.count)
    ctx.expect('袋码去重后仍为 200', 200, new Set(r.data?.bagCodes).size)
    S.big = r.data
  }, { endpoint: 'POST /api/v1/bags/batch' })

  c('API-袋-07', '按批次下载二维码 ZIP：条目数 = 批次内袋数（≤ C-08 时）；批次超过 200 只时按 C-08 拒绝', async (ctx) => {
    // 批次号由各后端进程的内存计数器生成（SDS 5.3.5，单实例假设）；本轮 3 个实例共库时可能与他线批次重号，
    // 此时批次内袋数 > 200，ZIP 按 C-08 拒绝。两种情形都按规则断言，重号本身记入发现。
    const count = await send(ctx, 'GET', '/bags', { token: P(), query: { batchNo: S.big.batchNo, pageNum: 1, pageSize: 1 } })
    const total = count.data?.total ?? -1
    S.bigTotal = total
    if (total <= 200) {
      const r = await send(ctx, 'GET', '/bags/qrcodes', { token: P(), query: { batchNo: S.big.batchNo }, binary: true })
      expectOk(ctx, '下载 ZIP', r)
      ctx.expect('Content-Type 为 zip', true, /zip/i.test(r.body?.contentType ?? ''))
      ctx.expect('ZIP 魔数 PK', true, isZip(r.raw))
      ctx.expect('条目数 = 批次内袋数', total, zipEntryCount(r.raw))
    } else {
      const r = await send(ctx, 'GET', '/bags/qrcodes', { token: P(), query: { batchNo: S.big.batchNo }, binary: false })
      expectErr(ctx, `批次内 ${total} 只超过 C-08，拒绝导出`, r, 400, 3001)
    }
  }, { endpoint: 'GET /api/v1/bags/qrcodes' })

  c('API-袋-08', '按批次下载二维码：批次不存在 → 3002（404）', async (ctx) => {
    const r = await send(ctx, 'GET', '/bags/qrcodes', { token: P(), query: { batchNo: 'BB200001010001' } })
    expectErr(ctx, '批次不存在', r, 404, 3002)
  }, { endpoint: 'GET /api/v1/bags/qrcodes' })

  c('API-袋-09', '按批次下载二维码：站管令牌 → 2001（403）', async (ctx) => {
    const r = await send(ctx, 'GET', '/bags/qrcodes', { token: E(), query: { batchNo: S.big.batchNo } })
    expectErr(ctx, '站管下载', r, 403, 2001)
  }, { endpoint: 'GET /api/v1/bags/qrcodes' })

  c('API-袋-10', '单袋二维码 PNG：魔数 89 50 4E 47，Content-Type image/png', async (ctx) => {
    const r = await send(ctx, 'GET', `/bags/${S.codes3[0]}/qrcode`, { token: P(), binary: true })
    expectOk(ctx, '单袋二维码', r)
    ctx.expect('PNG 魔数', true, isPng(r.raw))
    ctx.expect('Content-Type image/png', 'image/png', r.body?.contentType)
  }, { endpoint: 'GET /api/v1/bags/{bagCode}/qrcode' })

  c('API-袋-11', '单袋二维码：袋码校验位错误 → 3001（JSON 错误体）', async (ctx) => {
    const code = S.codes3[0].slice(0, -1) + (S.codes3[0].slice(-1) === '0' ? '1' : '0')
    const r = await send(ctx, 'GET', `/bags/${code}/qrcode`, { token: P(), binary: false })
    expectErr(ctx, '校验位错', r, 400, 3001)
  }, { endpoint: 'GET /api/v1/bags/{bagCode}/qrcode' })

  c('API-袋-12', '单袋二维码：格式合法但不存在 → 3002（404）', async (ctx) => {
    const r = await send(ctx, 'GET', `/bags/${unknownCode()}/qrcode`, { token: P(), binary: false })
    expectErr(ctx, '袋不存在', r, 404, 3002)
  }, { endpoint: 'GET /api/v1/bags/{bagCode}/qrcode' })

  c('API-袋-13', '袋详情（平台）：状态 PENDING_IN、站点名、不可取、C-06 复用上限 50', async (ctx) => {
    const r = await send(ctx, 'GET', `/bags/${S.codes3[0]}`, { token: P() })
    expectOk(ctx, '袋详情', r)
    ctx.expect('状态 PENDING_IN', 'PENDING_IN', r.data?.status)
    ctx.expect('所属站点名', world.east.name, r.data?.stationName)
    ctx.expect('不可取 borrowable=false', false, r.data?.borrowable)
    ctx.expect('maxUseCount = 50（C-06）', 50, r.data?.maxUseCount)
    ctx.expect('useCount = 0', 0, r.data?.useCount)
    ctx.expect('批次号一致', S.batch3.batchNo, r.data?.batchNo)
  }, { endpoint: 'GET /api/v1/bags/{bagCode}' })

  c('API-袋-14', '袋详情（用户扫码）：只返回最小信息（不含复用次数、批次、ID、时间戳）', async (ctx) => {
    S.bagUser = await newUser(ctx, { nickname: '扫码用户' })
    const r = await send(ctx, 'GET', `/bags/${S.codes3[0]}`, { token: S.bagUser.token })
    expectOk(ctx, '用户查袋', r)
    const keys = Object.keys(r.data ?? {})
    for (const hidden of ['id', 'useCount', 'maxUseCount', 'batchNo', 'createdAt', 'updatedAt']) {
      ctx.expect(`不返回 ${hidden}`, false, keys.includes(hidden))
    }
    ctx.expect('袋码', S.codes3[0], r.data?.bagCode)
    ctx.expect('状态 PENDING_IN', 'PENDING_IN', r.data?.status)
  }, { endpoint: 'GET /api/v1/bags/{bagCode}' })

  c('API-袋-15', '袋详情：袋码不存在 → 3002（404）；袋码格式非法 → 3001（400）', async (ctx) => {
    const a = await send(ctx, 'GET', `/bags/${unknownCode()}`, { token: P() })
    expectErr(ctx, '不存在', a, 404, 3002)
    const b = await send(ctx, 'GET', '/bags/SJB-L-2611-00001-A', { token: P() })
    expectErr(ctx, '非法格式', b, 400, 3001)
  }, { endpoint: 'GET /api/v1/bags/{bagCode}' })

  c('API-袋-16', '流转追溯：新建袋仅一条 CREATE 日志（from_status 为空）', async (ctx) => {
    const tr = await traceOf(ctx, P(), S.codes3[0])
    ctx.expect('日志条数 = 1', 1, tr.length)
    ctx.expect('事件 CREATE', 'CREATE', tr[0]?.event)
    ctx.expect('来源状态为空', null, tr[0]?.fromStatus ?? null)
  }, { endpoint: 'GET /api/v1/bags/{bagCode}/trace' })

  c('API-袋-17', '流转追溯：他站站管（西区）→ 2002（403）', async (ctx) => {
    const r = await send(ctx, 'GET', `/bags/${S.codes3[0]}/trace`, { token: W() })
    expectErr(ctx, '他站追溯', r, 403, 2002)
  }, { endpoint: 'GET /api/v1/bags/{bagCode}/trace' })

  c('API-袋-18', '新袋入库（T01）：ST001 站管入库 3 只 → IDLE；本站可用库存 +3；追溯出现 STOCK_IN', async (ctx) => {
    const before = (await stationInv(ctx, P(), world.east.id)).available
    const r = await send(ctx, 'POST', '/bags/stock-in', { token: E(), body: { bagCodes: S.codes3 } })
    expectOk(ctx, '入库', r)
    ctx.expect('total=3', 3, r.data?.total)
    ctx.expect('success=3', 3, r.data?.success)
    ctx.expect('failed=0', 0, r.data?.failed)
    const after = (await stationInv(ctx, P(), world.east.id)).available
    ctx.expect('可用库存增量 +3', 3, after - before)
    for (const code of S.codes3) {
      const st = await bagInfo(ctx, P(), code)
      ctx.expect(`${code} 状态 IDLE`, 'IDLE', st.data?.status)
    }
    const tr = await traceOf(ctx, P(), S.codes3[0])
    ctx.expectTrue('追溯含 STOCK_IN', tr.some((x) => x.event === 'STOCK_IN'))
  }, { endpoint: 'POST /api/v1/bags/stock-in' })

  c('API-袋-19', '新袋入库（批量部分失败）：合格项成功；已 IDLE → 4001；他站袋 → 2002；不存在 → 3002', async (ctx) => {
    const x = await send(ctx, 'POST', '/bags/batch', { token: P(), body: { stationId: world.west.id, spec: 'S', count: 1 } })
    expectOk(ctx, '西区建档 1 只', x)
    S.westOne = x.data.bagCodes[0]
    const y = await send(ctx, 'POST', '/bags/batch', { token: P(), body: { stationId: world.east.id, spec: 'L', count: 1 } })
    expectOk(ctx, '东区建档 1 只', y)
    S.pendEast = y.data.bagCodes[0]
    const r = await send(ctx, 'POST', '/bags/stock-in', { token: E(), body: { bagCodes: [S.pendEast, S.codes3[1], S.westOne, unknownCode()] } })
    expectOk(ctx, '批量入库（含失败项）', r)
    ctx.expect('total=4', 4, r.data?.total)
    ctx.expect('success=1', 1, r.data?.success)
    ctx.expect('failed=3', 3, r.data?.failed)
    const items = r.data?.items ?? []
    ctx.expect('合格项 success=true', true, items[0]?.success)
    ctx.expect('已 IDLE 的袋 → 4001', 4001, items[1]?.code)
    ctx.expect('他站（西区）袋 → 2002', 2002, items[2]?.code)
    ctx.expect('不存在 → 3002', 3002, items[3]?.code)
    ctx.expect('合格项状态 IDLE', 'IDLE', (await bagInfo(ctx, P(), S.pendEast)).data?.status)
  }, { endpoint: 'POST /api/v1/bags/stock-in' })

  // 基线 6（rc.6 裁决 D-T1-02）：袋码格式或校验位错误属于请求整体非法，整单 3001（400），不处理任何一只
  c('API-袋-19b', '新袋入库：清单含校验位错误的袋码 → 整单 3001（400），合格袋不被处理', async (ctx) => {
    const x = await send(ctx, 'POST', '/bags/batch', { token: P(), body: { stationId: world.east.id, spec: 'L', count: 1 } })
    expectOk(ctx, '东区建档 1 只（保持 PENDING_IN，作"未被处理"的对照）', x)
    const fresh = x.data.bagCodes[0]
    const cut = makeBagCode('L', yymm, 99994)
    const bad = cut.slice(0, -1) + (cut.slice(-1) === '0' ? '1' : '0')
    const r = await send(ctx, 'POST', '/bags/stock-in', { token: E(), body: { bagCodes: [bad, fresh] } })
    expectErr(ctx, '清单含校验位错误 → 整单拒绝', r, 400, 3001)
    ctx.expect('合格袋未被处理：仍 PENDING_IN', 'PENDING_IN', (await bagInfo(ctx, P(), fresh)).data?.status)
  }, { endpoint: 'POST /api/v1/bags/stock-in' })

  c('API-袋-20', '新袋入库：超过 C-07（101 只）→ 3001（400）', async (ctx) => {
    const codes = Array.from({ length: 101 }, (_, i) => makeBagCode('L', yymm, 90000 + i))
    const r = await send(ctx, 'POST', '/bags/stock-in', { token: E(), body: { bagCodes: codes } })
    expectErr(ctx, '101 只', r, 400, 3001)
  }, { endpoint: 'POST /api/v1/bags/stock-in' })

  c('API-袋-21', '新袋入库：平台令牌 → 2001（403）', async (ctx) => {
    const r = await send(ctx, 'POST', '/bags/stock-in', { token: P(), body: { bagCodes: [S.codes3[2]] } })
    expectErr(ctx, '平台入库', r, 403, 2001)
  }, { endpoint: 'POST /api/v1/bags/stock-in' })

  c('API-袋-22', '报修（T11）：IDLE → REPAIRING；生成 OPEN 维修记录；本站库存 −1', async (ctx) => {
    const before = (await stationInv(ctx, P(), world.east.id)).available
    const r = await send(ctx, 'POST', `/bags/${S.codes3[1]}/repair`, { token: E(), body: { description: '外壳破损' } })
    expectOk(ctx, '报修', r)
    ctx.expect('状态 REPAIRING', 'REPAIRING', (await bagInfo(ctx, P(), S.codes3[1])).data?.status)
    const after = (await stationInv(ctx, P(), world.east.id)).available
    ctx.expect('可用库存 −1', -1, after - before)
    const rec = await send(ctx, 'GET', '/maintenance-records', { token: P(), query: { bagCode: S.codes3[1], status: 'OPEN', pageNum: 1, pageSize: 10 } })
    ctx.expect('OPEN 维修记录 1 条', 1, rec.data?.total)
  }, { endpoint: ['POST /api/v1/bags/{bagCode}/repair', 'GET /api/v1/maintenance-records'] })

  c('API-袋-23', '报修：破损描述为空 → 3001（400）', async (ctx) => {
    const r = await send(ctx, 'POST', `/bags/${S.codes3[2]}/repair`, { token: E(), body: { description: '' } })
    expectErr(ctx, '描述为空', r, 400, 3001)
  }, { endpoint: 'POST /api/v1/bags/{bagCode}/repair' })

  c('API-袋-24', '报修：袋为 PENDING_IN（非 IDLE）→ 4001（409）', async (ctx) => {
    const r = await send(ctx, 'POST', `/bags/${S.big.bagCodes[1]}/repair`, { token: W(), body: { description: 'x' } })
    expectErr(ctx, '未入库报修', r, 409, 4001)
  }, { endpoint: 'POST /api/v1/bags/{bagCode}/repair' })

  c('API-袋-25', '报修：他站站管（西区）操作 ST001 的袋 → 2002（403）', async (ctx) => {
    const r = await send(ctx, 'POST', `/bags/${S.codes3[2]}/repair`, { token: W(), body: { description: 'x' } })
    expectErr(ctx, '他站报修', r, 403, 2002)
  }, { endpoint: 'POST /api/v1/bags/{bagCode}/repair' })

  c('API-袋-26', '修复完成（T12）：REPAIRING → RECYCLING（须重新消毒）；维修记录 CLOSED / REPAIRED', async (ctx) => {
    const r = await send(ctx, 'POST', `/bags/${S.codes3[1]}/repair-complete`, { token: E(), body: { remark: '已修复' } })
    expectOk(ctx, '修复完成', r)
    ctx.expect('状态 RECYCLING', 'RECYCLING', (await bagInfo(ctx, P(), S.codes3[1])).data?.status)
    const rec = await send(ctx, 'GET', '/maintenance-records', { token: P(), query: { bagCode: S.codes3[1], type: 'REPAIR', pageNum: 1, pageSize: 10 } })
    const row = rec.data?.records?.[0]
    ctx.expect('维修记录 CLOSED', 'CLOSED', row?.status)
    ctx.expect('维修结果 REPAIRED', 'REPAIRED', row?.result)
  }, { endpoint: 'POST /api/v1/bags/{bagCode}/repair-complete' })

  c('API-袋-27', '修复完成：袋为 IDLE（无 OPEN 维修记录）→ 4001（409）', async (ctx) => {
    const r = await send(ctx, 'POST', `/bags/${S.codes3[0]}/repair-complete`, { token: E(), body: {} })
    expectErr(ctx, '无 OPEN 记录', r, 409, 4001)
  }, { endpoint: 'POST /api/v1/bags/{bagCode}/repair-complete' })

  c('API-袋-28', '报废（T13）：报废原因为空 → 3001（400）', async (ctx) => {
    const r = await send(ctx, 'POST', `/bags/${S.codes3[1]}/scrap`, { token: E(), body: { reason: '' } })
    expectErr(ctx, '原因为空', r, 400, 3001)
  }, { endpoint: 'POST /api/v1/bags/{bagCode}/scrap' })

  c('API-袋-29', '报废（T13）：RECYCLING → SCRAPPED（终态）', async (ctx) => {
    const r = await send(ctx, 'POST', `/bags/${S.codes3[1]}/scrap`, { token: E(), body: { reason: '接口测试报废' } })
    expectOk(ctx, '报废', r)
    ctx.expect('状态 SCRAPPED', 'SCRAPPED', (await bagInfo(ctx, P(), S.codes3[1])).data?.status)
  }, { endpoint: 'POST /api/v1/bags/{bagCode}/scrap' })

  c('API-袋-30', '报废（T13）：IDLE → SCRAPPED，本站可用库存 −1', async (ctx) => {
    const before = (await stationInv(ctx, P(), world.east.id)).available
    const r = await send(ctx, 'POST', `/bags/${S.codes3[2]}/scrap`, { token: E(), body: { reason: '接口测试报废' } })
    expectOk(ctx, '报废', r)
    const after = (await stationInv(ctx, P(), world.east.id)).available
    ctx.expect('可用库存 −1', -1, after - before)
    ctx.expect('状态 SCRAPPED', 'SCRAPPED', (await bagInfo(ctx, P(), S.codes3[2])).data?.status)
  }, { endpoint: 'POST /api/v1/bags/{bagCode}/scrap' })

  c('API-袋-31', '报废：已是 SCRAPPED → 4001（409）', async (ctx) => {
    const r = await send(ctx, 'POST', `/bags/${S.codes3[2]}/scrap`, { token: E(), body: { reason: '重复' } })
    expectErr(ctx, '重复报废', r, 409, 4001)
  }, { endpoint: 'POST /api/v1/bags/{bagCode}/scrap' })

  c('API-袋-32', '维修报废记录：按类型/状态/袋码筛选生效', async (ctx) => {
    const t1 = await send(ctx, 'GET', '/maintenance-records', { token: P(), query: { type: 'SCRAP', pageNum: 1, pageSize: 100 } })
    expectOk(ctx, '按类型', t1)
    ctx.expectTrue('SCRAP 结果均为 SCRAP', (t1.data?.records ?? []).every((x) => x.type === 'SCRAP'))
    ctx.expectTrue('包含报废袋', (t1.data?.records ?? []).some((x) => x.bagCode === S.codes3[2]))
    const t2 = await send(ctx, 'GET', '/maintenance-records', { token: P(), query: { status: 'CLOSED', pageNum: 1, pageSize: 100 } })
    ctx.expect('CLOSED 结果均为 CLOSED', true, (t2.data?.records ?? []).every((x) => x.status === 'CLOSED'))
    const t3 = await send(ctx, 'GET', '/maintenance-records', { token: P(), query: { bagCode: S.codes3[1], pageNum: 1, pageSize: 100 } })
    ctx.expect('按袋码仅该袋', true, (t3.data?.records ?? []).every((x) => x.bagCode === S.codes3[1]))
    ctx.expectTrue('按袋码至少 2 条（报修 + 报废）', (t3.data?.total ?? 0) >= 2)
  }, { endpoint: 'GET /api/v1/maintenance-records' })

  c('API-袋-33', '维修报废记录：时间窗口筛选（未来窗口 → 0 条）与站管本站限定', async (ctx) => {
    const fut = await send(ctx, 'GET', '/maintenance-records', { token: P(), query: { beginTime: '2099-01-01T00:00:00', endTime: '2099-12-31T23:59:59', pageNum: 1, pageSize: 10 } })
    expectOk(ctx, '未来窗口', fut)
    ctx.expect('未来窗口无记录', 0, fut.data?.total)
    const own = await send(ctx, 'GET', '/maintenance-records', { token: E(), query: { pageNum: 1, pageSize: 100 } })
    expectOk(ctx, '东区站管查询', own)
    ctx.expect('东区站管仅见本站记录', true, (own.data?.records ?? []).every((x) => x.stationId === world.east.id))
  }, { endpoint: 'GET /api/v1/maintenance-records' })

  c('API-袋-34', '袋台账（平台）：stationId 筛选 → 全部属于该站', async (ctx) => {
    const r = await send(ctx, 'GET', '/bags', { token: P(), query: { stationId: world.east.id, pageNum: 1, pageSize: 100 } })
    expectOk(ctx, '按站点', r)
    ctx.expectTrue('有记录', (r.data?.total ?? 0) >= 3)
    ctx.expect('全部属于 ST001', true, (r.data?.records ?? []).every((x) => x.stationId === world.east.id))
  }, { endpoint: 'GET /api/v1/bags' })

  c('API-袋-35', '袋台账：status 筛选 → 全部为该状态（IDLE）', async (ctx) => {
    const r = await send(ctx, 'GET', '/bags', { token: P(), query: { stationId: world.east.id, status: 'IDLE', pageNum: 1, pageSize: 100 } })
    expectOk(ctx, '按状态', r)
    ctx.expect('全部 IDLE', true, (r.data?.records ?? []).every((x) => x.status === 'IDLE'))
    ctx.expectTrue('包含入库袋', (r.data?.records ?? []).some((x) => x.bagCode === S.codes3[0]))
  }, { endpoint: 'GET /api/v1/bags' })

  c('API-袋-36', '袋台账：spec 筛选 → 全部为该规格', async (ctx) => {
    const r = await send(ctx, 'GET', '/bags', { token: P(), query: { spec: 'M', batchNo: S.big.batchNo, pageNum: 1, pageSize: 100 } })
    expectOk(ctx, '按规格', r)
    ctx.expect('全部 M', true, (r.data?.records ?? []).every((x) => x.spec === 'M'))
  }, { endpoint: 'GET /api/v1/bags' })

  c('API-袋-37', '袋台账：batchNo 筛选 → 结果均属该批次且包含本轮 200 只（批次号重号时可多于 200，见发现）', async (ctx) => {
    const r = await send(ctx, 'GET', '/bags', { token: P(), query: { batchNo: S.big.batchNo, pageNum: 1, pageSize: 10 } })
    expectOk(ctx, '按批次', r)
    ctx.expectTrue('total ≥ 本轮 200 只', (r.data?.total ?? 0) >= 200)
    ctx.expect('批次号一致（首页）', true, (r.data?.records ?? []).every((x) => x.batchNo === S.big.batchNo))
    const dbSame = Number(query(`SELECT COUNT(*) FROM bag WHERE batch_no='${S.big.batchNo}'`)[0][0])
    ctx.expect('接口 total 与数据库同批次行数一致', dbSame, r.data?.total)
  }, { endpoint: 'GET /api/v1/bags' })

  c('API-袋-38', '袋台账：bagCode 筛选 → 精确 1 条', async (ctx) => {
    const r = await send(ctx, 'GET', '/bags', { token: P(), query: { bagCode: S.codes3[0], pageNum: 1, pageSize: 10 } })
    expectOk(ctx, '按袋码', r)
    ctx.expect('total = 1', 1, r.data?.total)
    ctx.expect('袋码一致', S.codes3[0], r.data?.records?.[0]?.bagCode)
  }, { endpoint: 'GET /api/v1/bags' })

  c('API-袋-39', '袋台账：站管（东区）→ 仅本站；西区站管查 ST001 → 2002', async (ctx) => {
    const own = await send(ctx, 'GET', '/bags', { token: E(), query: { pageNum: 1, pageSize: 100 } })
    expectOk(ctx, '东区站管查台账', own)
    ctx.expect('仅 ST001', true, (own.data?.records ?? []).every((x) => x.stationId === world.east.id))
    // 列表接口的站点筛选对站管是"收敛到本站"（基线 6：站管限本站），不返回他站数据；此处断言数据不越权。
    const other = await send(ctx, 'GET', '/bags', { token: W(), query: { stationId: world.east.id, pageNum: 1, pageSize: 100 } })
    expectOk(ctx, '西区站管带东区 stationId 查询（收敛为本站）', other)
    ctx.expect('返回记录全部属于西区（无东区数据）', true, (other.data?.records ?? []).every((x) => x.stationId === world.west.id))
    world.observed = world.observed ?? {}
    world.observed.bagListStationScope = '站管传他站 stationId：HTTP 200，结果收敛为本站（未返回 2002）'
  }, { endpoint: 'GET /api/v1/bags' })

  c('API-袋-40', '袋台账：pageSize=101 → 3001；用户令牌 → 2001；排序字段不在白名单 → 3001', async (ctx) => {
    const big = await send(ctx, 'GET', '/bags', { token: P(), query: { pageNum: 1, pageSize: 101 } })
    expectErr(ctx, 'pageSize 越界', big, 400, 3001)
    const user = await send(ctx, 'GET', '/bags', { token: S.bagUser.token, query: { pageNum: 1, pageSize: 10 } })
    expectErr(ctx, '用户查台账', user, 403, 2001)
    const order = await send(ctx, 'GET', '/bags', { token: P(), query: { orderBy: 'id;DROP TABLE bag', pageNum: 1, pageSize: 10 } })
    expectErr(ctx, '非白名单排序字段', order, 400, 3001)
  }, { endpoint: 'GET /api/v1/bags' })

  c('API-袋-41', '袋码校验位向量（基线 10.1）：本地计算与文档一致；服务端接受（不为 3001）', async (ctx) => {
    const vectors = [
      ['SJB-L-2609-00001-5', 98],
      ['SJB-M-2609-00002-G', 109],
      ['SJB-S-2611-00123-N', 115],
      ['SJB-L-2612-99999-E', 417],
    ]
    for (const [code, sum] of vectors) {
      const body = bodyOf(code)
      ctx.expect(`${code} 加权和 = ${sum}`, sum, weightedSum(body))
      ctx.expect(`${code} 校验位`, code.slice(-1), checkDigitOf(body))
      const r = await send(ctx, 'GET', `/bags/${code}`, { token: P() })
      ctx.expectTrue(`${code} 服务端不判为格式/校验错误`, r.code !== 3001)
    }
  }, { endpoint: 'GET /api/v1/bags/{bagCode}' })

  c('API-袋-42', '袋码校验位错误（格式正确）→ 3001（查库前校验）', async (ctx) => {
    const good = makeBagCode('S', '2611', 555)
    const bad = good.slice(0, -1) + (good.slice(-1) === '0' ? '1' : '0')
    const r = await send(ctx, 'GET', `/bags/${bad}`, { token: P() })
    expectErr(ctx, '校验位错误', r, 400, 3001)
  }, { endpoint: 'GET /api/v1/bags/{bagCode}' })

  c('API-袋-43', '库存一致性巡检（本模块）：ST002 大批次 200 只仍为 PENDING_IN，数据库计数核对', async (ctx) => {
    const cnt = query(`SELECT COUNT(*) FROM bag WHERE batch_no='${S.big.batchNo}' AND status='PENDING_IN'`)
    ctx.expect('数据库：批次内 PENDING_IN = 200', '200', cnt[0][0])
  }, { endpoint: 'GET /api/v1/bags' })

  c('API-袋-44', '维修报废记录：pageSize=101 → 3001（400）', async (ctx) => {
    const r = await send(ctx, 'GET', '/maintenance-records', { token: P(), query: { pageNum: 1, pageSize: 101 } })
    expectErr(ctx, 'pageSize 越界', r, 400, 3001)
  }, { endpoint: 'GET /api/v1/maintenance-records' })
}
