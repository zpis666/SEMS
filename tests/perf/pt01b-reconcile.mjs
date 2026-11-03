// PT-01b 的定时对账核对（NFR-REL-04，基线 4.5 / C-13）。
// PT-01b 首轮后该站 Redis 库存偏高（预设 150），DB 为 0。本脚本不触发对账，只等待 C-13 定时对账（cron 每 10 分钟）
// 把该站 Redis 修正为 DB 值；等待上限自 PT-01b 结束时刻起算 --wait-s（默认 720 s = 12 min）。
// 证据：后端日志中 "库存对账修正 station=<id>: <旧> -> <新>" 且时间戳晚于 PT-01b 结束。
// 用法：node tests/perf/pt01b-reconcile.mjs --run <目录> [--wait-s 720]
import './_env.mjs'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { LOCAL_DIR } from '../api/lib/env.mjs'
import { checker, idleCount, parseArgs, redisGetNum, sleep, stockKey, writeJson } from './lib.mjs'

const args = parseArgs(process.argv.slice(2))
const runDir = args.run
if (!runDir) throw new Error('用法：node tests/perf/pt01b-reconcile.mjs --run <目录> [--wait-s 720]')
const src = JSON.parse(readFileSync(join(runDir, 'pt01-01b.json'), 'utf8'))
const stationId = src.stationId
const waitS = Number(args['wait-s'] ?? 720)
const roundEndMs = Date.parse(src.finishedAt)
const deadlineMs = roundEndMs + waitS * 1000
const ck = checker()

const first = []
let last = null
let polls = 0
let converged = false
for (;;) {
  const idle = await idleCount(stationId)
  const redis = await redisGetNum(stockKey(stationId))
  const at = new Date().toISOString()
  polls += 1
  last = { at, idle, redis }
  if (first.length < 3) first.push(last)
  if (redis === idle) {
    converged = true
    break
  }
  if (Date.now() >= deadlineMs) break
  await sleep(10_000)
}

const marker = `库存对账修正 station=${stationId}:`
const evidence = readFileSync(join(LOCAL_DIR, 'backend-8083.log'), 'utf8')
  .split(/\r?\n/)
  .filter((l) => l.includes(marker))
const afterRound = evidence.filter((l) => Date.parse(l.slice(0, 29)) >= roundEndMs)

ck.check('PT-01b：等待上限内 Redis 与 DB 收敛（NFR-REL-04）', converged, { last, polls })
// 机制说明（不计入总判定）：首轮内若已因即时对账（4003 触发，基线 4.5）收敛，则定时对账未被单独验证，须如实标注
const firstConverged = first[0].redis === first[0].idle
const mechanism = firstConverged
  ? '首轮结束时已一致（即时对账已在首轮内修正，定时对账未被单独触发）'
  : afterRound.length > 0 ? '收敛发生在 PT-01b 结束之后，日志有对账修正行' : '未知（未见对账修正行）'
ck.advisory('PT-01b：收敛机制（定时对账 vs 首轮内即时对账）', !firstConverged && afterRound.length > 0, { mechanism, linesAfterRound: afterRound.length })

const result = {
  test: 'PT-01b 定时对账核对',
  stationId,
  roundFinishedAt: src.finishedAt,
  waitLimitS: waitS,
  waitedS: Math.round((Date.now() - roundEndMs) / 1000),
  converged,
  mechanism,
  polls,
  firstPolls: first,
  lastPoll: last,
  correctionLines: afterRound.slice(0, 3).map((l) => l.replace(/^(\S+)\s+\S+\s+\d+\s+---.*?:\s*/, '$1 ')),
  checks: ck.items,
  passed: ck.passed,
}
writeJson(join(runDir, 'pt01b-reconcile.json'), result)
console.log(`[PT-01b 对账] 站 ${stationId}：收敛=${converged}，等待 ${result.waitedS} s（上限 ${waitS} s），轮询 ${polls} 次，最终 DB=${last.idle} Redis=${last.redis}`)
for (const l of result.correctionLines) console.log(`  日志：${l}`)
process.exitCode = ck.passed ? 0 : 1
