// PT-05：回收（T06/T08，站管 POST /recycles）与确认遗失（T16，平台 POST /orders/{no}/lost）并发作用于同一只袋。
// 每轮新造一套：站点（1 只袋）+ 站管 + 用户 → 用户取袋（T02）→ 启用登记（T04，订单 IN_USE）
//   → 夹具：把本轮自造订单的 borrowed_at 回拨 15 天（满足 C-04 的 14 天；方法同 tests/api/cases/_db.mjs，夹具直改库）
//   → 同一瞬间并发：站管回收 与 平台确认遗失。
// 合法终态（基线 4.3，单一回收入口：袋按当前状态路由 T06 / T08）：
//   A      回收先提交：袋 RECYCLING、订单 FINISHED；遗失失败（4001 / 4002 / 4005）。
//   B      遗失先提交，回收读到 LOST：回收路由 T08 成功；袋 RECYCLING、订单保持 LOST，lost_reason 追加一次"已找回"。两者都成功。
//   C-lost 同时提交、回收败于条件更新：袋 LOST、订单 LOST（遗失胜），回收失败码 4001 / 4002 / 4005。
// 其他任何终态（袋与订单矛盾、两者都失败、"已找回"重复或缺失）记为 ILLEGAL 缺陷，保留证据。
// SDS 12.4 PT-05 写"只有一个成功，另一个 4001/4002"，与路径 B 不一致：B 作为口径差异记录（advisory，待主会话裁决），断言不为符合 SDS 而改动。
// 用法：node tests/perf/pt05-recycle-lost.mjs [--rounds 30] [--run <目录>]
import './_env.mjs'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { request } from '../api/lib/client.mjs'
import { backdateOrderBorrowed } from '../api/cases/_db.mjs'
import {
  adminToken, burst, checker, consistencyCheck, countBy, createBags, createStation, createStationAdmin, idleCount,
  makeUsers, newRunDir, parseArgs, redisGetNum, sql, stockIn, stockKey, writeJson,
} from './lib.mjs'

const args = parseArgs(process.argv.slice(2))
const ROUNDS = Number(args.rounds ?? 30)
const runDir = args.run ?? newRunDir('pt05')
const LOSING = [4001, 4002, 4005]
const RX_BAG = /^[A-Za-z0-9-]+$/
const RX_ORDER = /^[A-Za-z0-9]+$/
const platform = await adminToken()
const ck = checker()
const rounds = []
const setupFailures = []

// 批量接口结果在 data.items 中：HTTP 成功但明细失败时，顶层 code 仍为 0
function recycleOutcome(r) {
  if (r.code !== 0) return { code: r.code }
  const item = r.data?.items?.[0]
  if (!item) return { code: -2 }
  return { code: item.success ? 0 : item.code }
}

function classify({ rec, lost, bagStatus, orderStatus, foundCount, reason }) {
  const recOk = rec === 0
  const lostOk = lost === 0
  if (recOk && !lostOk && LOSING.includes(lost) && bagStatus === 'RECYCLING' && orderStatus === 'FINISHED' && foundCount === 0) return 'A'
  if (recOk && lostOk && bagStatus === 'RECYCLING' && orderStatus === 'LOST' && foundCount === 1 && reason.startsWith('PT-05')) return 'B'
  if (!recOk && lostOk && LOSING.includes(rec) && bagStatus === 'LOST' && orderStatus === 'LOST' && foundCount === 0) return 'C-lost'
  return 'ILLEGAL'
}

for (let i = 1; i <= ROUNDS; i += 1) {
  const tag = `pt05-${String(i).padStart(2, '0')}`
  try {
    const station = await createStation(platform, tag)
    const stationAdmin = await createStationAdmin(platform, station, tag)
    const [bagCode] = await createBags(platform, station, 1)
    await stockIn(stationAdmin, [bagCode])
    const [user] = await makeUsers('pt05', 1)
    const borrowed = await request('POST', '/orders', { token: user.token, body: { bagCode, orderType: 'PICKUP', clientRequestId: randomUUID() } })
    if (borrowed.code !== 0) throw new Error(`取袋失败 code=${borrowed.code}`)
    const orderNo = borrowed.data.orderNo
    const started = await request('POST', `/orders/${orderNo}/start`, { token: user.token, body: { parcelCount: 1, pickupCodes: 'PT05' } })
    if (started.code !== 0) throw new Error(`启用登记失败 code=${started.code}`)
    if (!RX_ORDER.test(orderNo) || !RX_BAG.test(bagCode)) throw new Error('非法单号或袋码')
    backdateOrderBorrowed(orderNo, 15) // 夹具：本轮自造订单，回拨 15 天（C-04 为 14 天）

    const [recRes, lostRes] = await burst([
      () => request('POST', '/recycles', { token: stationAdmin, body: { bagCodes: [bagCode], remark: 'PT-05 回收' } }),
      () => request('POST', `/orders/${orderNo}/lost`, { token: platform, body: { reason: 'PT-05 遗失' } }),
    ])
    const rec = recycleOutcome(recRes)
    const lostCode = lostRes.code
    const [row] = await sql(`SELECT b.status, o.status, COALESCE(o.lost_reason, ''), COALESCE(o.recycle_station_id, 0) FROM bag b JOIN bag_order o ON o.bag_id = b.id WHERE b.bag_code = '${bagCode}' AND o.order_no = '${orderNo}'`)
    const reason = row[2]
    const foundCount = (reason.match(/已找回/g) ?? []).length
    const redis = await redisGetNum(stockKey(station))
    const idle = await idleCount(station)
    const classId = classify({ rec: rec.code, lost: lostCode, bagStatus: row[0], orderStatus: row[1], foundCount, reason })
    rounds.push({
      round: i, station, orderNo, bagCode, classId,
      recycleCode: rec.code, lostCode, recycleHttp: recRes.status, lostHttp: lostRes.status,
      bagStatus: row[0], orderStatus: row[1], lostReason: reason, foundCount, recycleStationId: Number(row[3]),
      redis, idle, stockConsistent: redis === idle,
    })
  } catch (e) {
    setupFailures.push({ round: i, error: String(e.message ?? e).slice(0, 200) })
  }
}

// ---------- 汇总与断言 ----------
const tally = countBy(rounds, (r) => r.classId)
const codePairs = countBy(rounds, (r) => `回收${r.recycleCode}/遗失${r.lostCode}`)
const illegal = rounds.filter((r) => r.classId === 'ILLEGAL')
const stockBad = rounds.filter((r) => !r.stockConsistent)
const cons = await consistencyCheck(3)

ck.check('造数与前置（每轮取袋 + 启用登记）全部成功', setupFailures.length === 0, { failures: setupFailures })
ck.check(`全部 ${ROUNDS} 轮的终态落在合法集合 {A, B, C-lost} 内`, illegal.length === 0 && rounds.length === ROUNDS, { illegal: illegal.map((r) => ({ round: r.round, recycleCode: r.recycleCode, lostCode: r.lostCode, bag: r.bagStatus, order: r.orderStatus, reason: r.lostReason })) })
ck.check('袋与订单无矛盾（终态组合与分类一致）', illegal.length === 0)
ck.check('库存一致：每轮 Redis 库存 = DB IDLE（本轮袋不经 IDLE）', stockBad.length === 0, { mismatched: stockBad.map((r) => r.round) })
ck.check('全部轮次结束后一致性巡检（@max_holding=3）无违例', cons.violations === 0, cons)
// 与 SDS 12.4 的差异（advisory，待主会话裁决）：SDS 写"只有一个成功"，路径 B 两者都成功
ck.advisory('SDS 12.4 PT-05 口径："只有一个成功，另一个 4001/4002"（路径 B 两者都成功，待主会话裁决）', tally.B === undefined, { B: tally.B ?? 0, rounds: rounds.length })

const result = {
  test: 'PT-05（回收与确认遗失并发）',
  rounds: ROUNDS,
  completed: rounds.length,
  setupFailures,
  tally: { A: tally.A ?? 0, B: tally.B ?? 0, 'C-lost': tally['C-lost'] ?? 0, ILLEGAL: tally.ILLEGAL ?? 0 },
  codePairs,
  consistency: cons,
  rounds_detail: rounds,
  checks: ck.items,
  passed: ck.passed,
  fixture: '夹具直改库：每轮自造订单的 bag_order.borrowed_at 回拨 15 天（tests/api/cases/_db.mjs 的 backdateOrderBorrowed）',
}
writeJson(join(runDir, 'pt05.json'), result)
console.log(`[PT-05] ${rounds.length}/${ROUNDS} 轮完成：A=${result.tally.A} B=${result.tally.B} C-lost=${result.tally['C-lost']} ILLEGAL=${result.tally.ILLEGAL}`)
console.log(`[PT-05] 错误码组合：${JSON.stringify(codePairs)}；一致性巡检违例 ${cons.violations}；断言 ${ck.items.filter((x) => x.pass).length}/${ck.items.length}`)
process.exitCode = ck.passed && rounds.length === ROUNDS ? 0 : 1
