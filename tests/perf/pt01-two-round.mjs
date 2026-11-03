// PT-01 / PT-01b（C-21 两轮口径，HTTP 层复现）。
//   首轮：N 个用户同时发出申领，第 i 个用户申领第 i mod M 只袋；
//   首轮后：核对 DB 与 Redis；不一致则等待即时对账（4003 误拒触发，C-27 冷却 30 s；本系统无对账 HTTP 端点）；
//   第二轮：首轮未成功的用户逐个申领剩余 IDLE 袋；
//   断言：累计成功数恰为袋数、IDLE=0、订单数=袋数、一致性巡检无违例；spike 变体另断言 Redis=0。
// 用法：node tests/perf/pt01-two-round.mjs [--variant spike|01b] [--run <结果目录>]
import './_env.mjs'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { request } from '../api/lib/client.mjs'
import {
  bagsFor, checker, consistencyCheck, countBy, idleBagCodes, idleCount, latencyStats, newRunDir, parseArgs,
  readContext, redisGetNum, redisSetStock, sleep, stationOrderCount, stockKey, usersFor, writeJson,
} from './lib.mjs'

const args = parseArgs(process.argv.slice(2))
const variant = args.variant ?? 'spike'
if (!['spike', '01b'].includes(variant)) throw new Error('--variant 只能是 spike 或 01b')

const ctx = readContext()
const stationKey = variant === '01b' ? 'pt01b' : 'spike'
const stationId = ctx.stations[stationKey].id
const bagCodes = bagsFor(stationKey)
const users = usersFor('spike')
const M = bagCodes.length
const N = users.length
if (M < 1 || N < 1) throw new Error(`站 ${stationKey} 袋数或用户数为 0`)

const runDir = args.run ?? newRunDir(`pt01-${variant}`)
const ck = checker()
const startedAt = new Date().toISOString()

// 首轮后的对账收敛：轮询 DB 与 Redis，最多等 timeoutMs（4003 误拒会异步触发即时对账）
async function waitConverge(timeoutMs) {
  const t0 = Date.now()
  for (;;) {
    const idle = await idleCount(stationId)
    const redis = await redisGetNum(stockKey(stationId))
    if (redis === idle) return { converged: true, redis, idle, waitedMs: Date.now() - t0 }
    if (Date.now() - t0 >= timeoutMs) return { converged: false, redis, idle, waitedMs: Date.now() - t0 }
    await sleep(5000)
  }
}

// ---------- 前置 ----------
const idle0 = await idleCount(stationId)
ck.check('前置：站点 IDLE = 建档袋数', idle0 === M, { idle: idle0, bags: M })
if (variant === '01b') await redisSetStock(stationId, 150) // PT-01b：预先把 Redis 库存改为 150（偏高）
const redis0 = await redisGetNum(stockKey(stationId))
console.log(`[${variant}] 站 ${stationId}：M=${M} 袋，N=${N} 用户，前置 Redis=${redis0} DB IDLE=${idle0}`)

// ---------- 第一轮（全部并发） ----------
let release
const gate = new Promise((r) => {
  release = r
})
const jobs = users.map(async (u, i) => {
  await gate
  const bagCode = bagCodes[i % M]
  const r = await request('POST', '/orders', { token: u.token, body: { bagCode, orderType: 'PICKUP', clientRequestId: randomUUID() } })
  return { i, code: r.code, status: r.status, ms: r.ms, orderNo: r.data?.orderNo ?? null }
})
release()
const round1 = await Promise.all(jobs)

const succ1 = round1.filter((r) => r.code === 0)
const codes1 = countBy(round1, (r) => String(r.code))
console.log(`[${variant}] 第一轮：成功 ${succ1.length}，错误码分布 ${JSON.stringify(codes1)}`)

ck.check('首轮：成功数 ≤ 袋数（不超发）', succ1.length <= M, { successes: succ1.length, bags: M })
const otherCodes = Object.keys(codes1).filter((c) => c !== '0')
ck.check('首轮：其余只为 4001 / 4002 / 4003', otherCodes.every((c) => ['4001', '4002', '4003'].includes(c)), codes1)
const idle1 = await idleCount(stationId)
ck.check('首轮后 DB：IDLE = 袋数 − 成功数', idle1 === M - succ1.length, { idle: idle1, expected: M - succ1.length })
const redis1 = await redisGetNum(stockKey(stationId))
if (variant === 'spike') {
  ck.check('首轮后：Redis 库存与 DB IDLE 一致', redis1 === idle1, { redis: redis1, idle: idle1 })
}

// ---------- 首轮后对账 ----------
let reconcile = { skipped: true }
if (redis1 !== idle1 && idle1 > 0) {
  reconcile = await waitConverge(35_000)
  console.log(`[${variant}] 对账等待：${JSON.stringify(reconcile)}`)
} else {
  reconcile = { skipped: true, reason: 'Redis 与 DB 已一致，无需等待对账' }
}

// ---------- 第二轮（首轮未成功的用户逐个申领剩余 IDLE 袋） ----------
const failed = round1.filter((r) => r.code !== 0)
const round2 = []
let pool = await idleBagCodes(stationId)
let stuck4003 = false
for (const f of failed) {
  if (pool.length === 0) break // 已无空闲袋，剩余用户不再申领
  const user = users[f.i]
  const outcome = { userIndex: f.i, ok: false, code: null }
  let waits = 0
  for (;;) {
    if (pool.length === 0) {
      outcome.code = 'NO_IDLE'
      break
    }
    const r = await request('POST', '/orders', { token: user.token, body: { bagCode: pool[0], orderType: 'PICKUP', clientRequestId: randomUUID() } })
    if (r.code === 0) {
      pool.shift()
      outcome.ok = true
      outcome.code = 0
      break
    }
    if (r.code === 4001 || r.code === 4002) {
      pool.shift() // 该袋已被他人取走，换下一只
      outcome.code = r.code
      continue
    }
    if (r.code === 4003) {
      // 闸门误拒（袋仍为 IDLE）：本次扫码触发单站即时对账，等待冷却后刷新空闲清单重试
      waits += 1
      if (waits > 8) {
        stuck4003 = true
        outcome.code = 4003
        break
      }
      await sleep(5000)
      pool = await idleBagCodes(stationId)
      continue
    }
    outcome.code = r.code
    break
  }
  round2.push(outcome)
  if (stuck4003 || pool.length === 0) break
}
const succ2 = round2.filter((o) => o.ok).length
console.log(`[${variant}] 第二轮：尝试 ${round2.length} 人，成功 ${succ2}`)

// ---------- 终态断言 ----------
const total = succ1.length + succ2
ck.check('两轮累计：成功数恰为袋数', total === M, { total, bags: M })
const idleFinal = await idleCount(stationId)
ck.check('两轮后：该站 IDLE = 0', idleFinal === 0, { idle: idleFinal })
const redisFinal = await redisGetNum(stockKey(stationId))
if (variant === 'spike') ck.check('两轮后：Redis 库存 = 0', redisFinal === 0, { redis: redisFinal })
// PT-01b 的 Redis 残留由定时对账（C-13）收敛：不在此等待，由 pt01b-reconcile.mjs 在其后核对（NFR-REL-04）
const orders = await stationOrderCount(stationId)
ck.check('订单数 = 袋数', orders === M, { orders, bags: M })
const cons = await consistencyCheck(3)
ck.check('一致性巡检（@max_holding=3）无违例', cons.violations === 0, cons)
if (stuck4003) ck.check('第二轮：4003 误拒在对账后恢复', false, { note: '等待 40 s 后仍为 4003，对账未收敛' })

const result = {
  test: `PT-01${variant === '01b' ? 'b' : ''}`,
  variant,
  startedAt,
  finishedAt: new Date().toISOString(),
  stationId,
  bags: M,
  users: N,
  preRedis: redis0,
  preIdle: idle0,
  round1: {
    successes: succ1.length,
    codes: codes1,
    latency: latencyStats(round1.map((r) => r.ms)),
    afterIdle: idle1,
    afterRedis: redis1,
  },
  reconcile,
  round2: { attempted: round2.length, successes: succ2, outcomes: countBy(round2, (o) => String(o.code)) },
  final: { idle: idleFinal, redis: redisFinal, orders, total },
  consistency: cons,
  checks: ck.items,
  passed: ck.passed,
}
writeJson(join(runDir, `pt01-${variant}.json`), result)
console.log(`[${variant}] 断言 ${ck.items.filter((i) => i.pass).length}/${ck.items.length} 通过，结果：${join(runDir, `pt01-${variant}.json`)}`)
for (const i of ck.items.filter((x) => !x.pass)) console.log(`  未通过：${i.name} ${JSON.stringify(i.detail ?? '')}`)
process.exitCode = ck.passed ? 0 : 1
