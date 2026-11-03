// PT-01c（Redis 停止后的首轮，基线 4.5 / 7.2.9；SDS 12.4 PT-01c）。
// 三段式，由 run-pt01c.ps1 调度（停止与恢复 sems-v1-redis 只在该脚本中发生）：
//   pre    ：Redis 在线。记录站点 IDLE、Redis 库存、8083 日志偏移量。
//   burst  ：先断言 Redis 确已不可达（PING 失败），否则中止；500 个用户同时申领，第 i 个用户申领第 i mod M 只袋。
//            本阶段不访问 Redis，只用 HTTP 与 SQL（sems_app 只读）。
//   verify ：Redis 已恢复。断言 PING=PONG、验证码接口（经 Redis 读写）正常、DB 终态与一致性巡检。
//            统计停止期间日志中的 "Redis 不可用 / 跳过闸门" 与 ERROR 条数。
// 预期（基线 4.5 与 SDS 12.4 PT-01c）：无闸门即无误拒，单轮成功数恰为袋数，其余只为 4001 或 4002。
// 用法：node tests/perf/pt01c.mjs --phase pre|burst|verify --run <目录>
import './_env.mjs'
import { randomUUID } from 'node:crypto'
import { closeSync, openSync, readFileSync, readSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { request } from '../api/lib/client.mjs'
import { LOCAL_DIR } from '../api/lib/env.mjs'
import { redisCli } from '../api/lib/captcha.mjs'
import {
  bagsFor, burst, checker, consistencyCheck, countBy, idleCount, latencyStats, parseArgs, readContext,
  redisGetNum, stationOrderCount, stockKey, usersFor, writeJson,
} from './lib.mjs'

const args = parseArgs(process.argv.slice(2))
const phase = args.phase
const runDir = args.run
if (!['pre', 'burst', 'verify'].includes(phase) || !runDir) {
  throw new Error('用法：node tests/perf/pt01c.mjs --phase pre|burst|verify --run <目录>')
}
const LOG = join(LOCAL_DIR, 'backend-8083.log')
const stateFile = join(runDir, 'pt01c-state.json')
const ctx = readContext()
const st = ctx.stations.spike
const users = usersFor('spike')
const bagCodes = bagsFor('spike')
const M = bagCodes.length
const N = users.length

async function redisReachable() {
  try {
    return (await redisCli(['PING'])) === 'PONG'
  } catch {
    return false
  }
}

// 从偏移量起读取日志（只读新增部分）
function logSince(offset) {
  const size = statSync(LOG).size
  const len = size - offset
  if (len <= 0) return []
  const buf = Buffer.alloc(len)
  const fd = openSync(LOG, 'r')
  try {
    readSync(fd, buf, 0, len, offset)
  } finally {
    closeSync(fd)
  }
  return buf.toString('utf8').split(/\r?\n/)
}

const ck = checker()

if (phase === 'pre') {
  ck.check('pre：Redis 在线（PING=PONG）', await redisReachable())
  const idle0 = await idleCount(st.id)
  ck.check('pre：站点 IDLE = 袋数', idle0 === M, { idle: idle0, bags: M })
  const redis0 = await redisGetNum(stockKey(st.id))
  writeJson(stateFile, {
    stationId: st.id, bags: M, users: N, idle0, redis0,
    logOffset: statSync(LOG).size, preAt: new Date().toISOString(),
  })
  console.log(`[pre] 站 ${st.id}：M=${M}，N=${N}，IDLE=${idle0}，Redis=${redis0}`)
  process.exitCode = ck.passed ? 0 : 1
} else if (phase === 'burst') {
  const state = JSON.parse(readFileSync(stateFile, 'utf8'))
  const down = !(await redisReachable())
  ck.check('burst 前置：Redis 不可达（已停止）', down)
  if (!down) {
    writeJson(join(runDir, 'pt01c-burst.json'), { aborted: 'Redis 仍在线，未执行首轮', checks: ck.items })
    console.error('burst 中止：Redis 仍在线（应先 docker stop）')
    process.exitCode = 1
  } else {
    const startedAt = new Date().toISOString()
    const results = await burst(users.map((u, i) => () =>
      request('POST', '/orders', { token: u.token, body: { bagCode: bagCodes[i % M], orderType: 'PICKUP', clientRequestId: randomUUID() } })
        .then((r) => ({ i, code: r.code, status: r.status, ms: r.ms, message: r.message }))))
    const finishedAt = new Date().toISOString()
    const succ = results.filter((r) => r.code === 0).length
    const codes = countBy(results, (r) => String(r.code))
    const others = Object.keys(codes).filter((c) => c !== '0')
    const idle1 = await idleCount(st.id)
    const orders = await stationOrderCount(st.id)
    ck.check('首轮（Redis 停止）：成功数恰为袋数', succ === M, { successes: succ, bags: M })
    ck.check('首轮（Redis 停止）：其余仅 4001 / 4002', others.every((c) => ['4001', '4002'].includes(c)), codes)
    ck.check('首轮（Redis 停止）：DB IDLE = 袋数 − 成功数', idle1 === M - succ, { idle: idle1 })
    writeJson(join(runDir, 'pt01c-burst.json'), {
      startedAt, finishedAt, successes: succ, codes, latency: latencyStats(results.map((r) => r.ms)),
      idleAfterBurst: idle1, ordersAfterBurst: orders, checks: ck.items, passed: ck.passed,
    })
    console.log(`[burst] Redis 停止中首轮：成功 ${succ}，分布 ${JSON.stringify(codes)}，DB IDLE=${idle1}，订单 ${orders}`)
    process.exitCode = ck.passed ? 0 : 1
  }
} else {
  const state = JSON.parse(readFileSync(stateFile, 'utf8'))
  const burstRes = JSON.parse(readFileSync(join(runDir, 'pt01c-burst.json'), 'utf8'))
  const pong = await redisReachable()
  ck.check('verify：Redis 已恢复（PING=PONG）', pong)
  const cap = await request('GET', '/auth/captcha')
  ck.check('verify：验证码接口正常（经 Redis 读写，code=0）', cap.code === 0, { code: cap.code, status: cap.status })
  const health = await request('GET', '/api/health', { root: true })
  ck.check('verify：后端健康（UP）', health.body?.status === 'UP', { status: health.status })
  const idle = await idleCount(st.id)
  const orders = await stationOrderCount(st.id)
  const cons = await consistencyCheck(3)
  ck.check('终态：该站 IDLE = 0', idle === 0, { idle })
  ck.check('终态：订单数 = 袋数', orders === M, { orders, bags: M })
  ck.check('终态：一致性巡检（@max_holding=3）无违例', cons.violations === 0, cons)

  const lines = logSince(state.logOffset)
  const redisWarn = lines.filter((l) => /Redis 不可用|跳过闸门/.test(l))
  const errs = lines.filter((l) => / ERROR /.test(l))
  const errTop = countBy(errs, (l) => (l.split(' : ')[1] ?? l).slice(0, 120))
  ck.advisory('Redis 停止期间 ERROR 日志条数（待主会话裁决是否属于预期降级）', errs.length === 0, { errors: errs.length, top: errTop })

  const result = {
    test: 'PT-01c（Redis 停止后首轮）',
    stationId: st.id, bags: M, users: N, pre: state, burst: burstRes,
    verify: { idle, orders, consistency: cons, captchaCode: cap.code, redisPong: pong },
    logWindow: { redisUnavailableWarnLines: redisWarn.length, errorLines: errs.length, errorTop: errTop },
    checks: ck.items,
    passed: ck.passed && burstRes.passed,
  }
  writeJson(join(runDir, 'pt01c.json'), result)
  console.log(`[verify] Redis=${pong ? 'PONG' : '不可达'}，验证码=${cap.code}，IDLE=${idle}，订单=${orders}，巡检违例=${cons.violations}`)
  console.log(`[verify] 日志窗口：Redis 降级 WARN ${redisWarn.length} 行，ERROR ${errs.length} 行`)
  process.exitCode = ck.passed && burstRes.passed ? 0 : 1
}
