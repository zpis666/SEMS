// 造数（幂等语义：每次运行新建一整套站点、袋、用户，不复用旧数据）。
// 用法：node tests/perf/prepare.mjs [--users 500] [--bags 100] [--pt02-users 50]
//   冒烟：node tests/perf/prepare.mjs --users 20 --bags 10 --pt02-users 5
// 站点（每站一名站管，经 API 建档、入库，库存键预热为 IDLE 数）：
//   spike  PT-01 第一轮/第二轮（--bags 只）     jmeter  JMeter 首轮 spike（--bags 只）
//   pt01b  PT-01b（--bags 只，Redis 库存在测试内改为 150）
//   borrow borrow-p95 取袋-撤回循环（--bags 只，每行一只袋）
//   pt02a / pt02b  PT-02（各 1 只袋；pt02b 测试内把库存键改为 50 以走条件更新）
//   pt03   PT-03（11 只袋：先借 1 只，再并发 10 只）
//   pt04   PT-04（5 只袋：同一 clientRequestId 并发 5 次）
// 用户池：spike（N，PT-01/JMeter/pt01b 共用，每人每阶段至多 1 只，合计 ≤ C-01）、
//         borrow（= --bags，取袋-撤回循环）、pt02（--pt02-users）、dedicated（2，PT-03/PT-04 专用）。
// 产出（tests/.local/perf/，gitignore）：users.csv、bags.csv、spike.csv、borrow.csv、read.csv、admin.csv、context.json
import './_env.mjs'
import { join } from 'node:path'
import {
  DATA_DIR, adminToken, createBags, createStation, createStationAdmin, idleCount, intArg, makeUsers, parseArgs,
  redisSetStock, stockIn, writeCsv, writeJson,
} from './lib.mjs'

const args = parseArgs(process.argv.slice(2))
const N = intArg(args, 'users', 500)
const M = intArg(args, 'bags', 100)
const P = intArg(args, 'pt02-users', 50)

const started = Date.now()
const platform = await adminToken()

const STATION_SPECS = [
  { key: 'spike', bags: M },
  { key: 'jmeter', bags: M },
  { key: 'pt01b', bags: M },
  { key: 'borrow', bags: M },
  { key: 'pt02a', bags: 1 },
  { key: 'pt02b', bags: 1 },
  { key: 'pt03', bags: 11 },
  { key: 'pt04', bags: 5 },
]

const stations = {}
for (const spec of STATION_SPECS) {
  const id = await createStation(platform, spec.key)
  const stationAdmin = await createStationAdmin(platform, id, spec.key)
  const bagCodes = await createBags(platform, id, spec.bags)
  await stockIn(stationAdmin, bagCodes)
  const idle = await idleCount(id)
  if (idle !== spec.bags) throw new Error(`站 ${spec.key} 入库后 IDLE=${idle}，期望 ${spec.bags}`)
  await redisSetStock(id, idle) // 预热库存键为 IDLE 数（等同首次懒加载 rebuild 的结果，SDS 7.2.3）
  stations[spec.key] = { id, bags: spec.bags, bagCodes, adminToken: stationAdmin }
  console.log(`站 ${spec.key}：id=${id} 袋=${spec.bags} 已入库并预热库存键`)
}

const pools = {
  spike: await makeUsers('spike', N),
  borrow: await makeUsers('borrow', M),
  pt02: await makeUsers('pt02', P),
  dedicated: await makeUsers('dedicated', 2),
}
for (const [name, list] of Object.entries(pools)) console.log(`用户池 ${name}：${list.length} 人（注册并登录）`)

// 配对：JMeter spike 第 i 个用户申领 jmeter 站第 i mod M 只袋（与 PT-01 口径一致）
const spikeRows = pools.spike.map((u, i) => ({ token: u.token, userId: u.userId, bagCode: stations.jmeter.bagCodes[i % M] }))
const borrowRows = pools.borrow.map((u, i) => ({ token: u.token, userId: u.userId, bagCode: stations.borrow.bagCodes[i] }))

writeCsv(join(DATA_DIR, 'users.csv'), ['phone', 'token', 'userId', 'pool'],
  Object.values(pools).flat())
writeCsv(join(DATA_DIR, 'bags.csv'), ['station', 'stationId', 'bagCode'],
  Object.entries(stations).flatMap(([key, s]) => s.bagCodes.map((bagCode) => ({ station: key, stationId: s.id, bagCode }))))
writeCsv(join(DATA_DIR, 'spike.csv'), ['token', 'userId', 'bagCode'], spikeRows)
writeCsv(join(DATA_DIR, 'borrow.csv'), ['token', 'userId', 'bagCode'], borrowRows)
writeCsv(join(DATA_DIR, 'read.csv'), ['token', 'userId'], pools.spike.map((u) => ({ token: u.token, userId: u.userId })))
// read-p95 的台账与流水以 spike 站的站管身份查询（任务书：站管台账；站管只能看本站）
writeCsv(join(DATA_DIR, 'admin.csv'), ['adminToken'], [{ adminToken: stations.spike.adminToken }])

writeJson(join(DATA_DIR, 'context.json'), {
  createdAt: new Date().toISOString(),
  elapsedS: Math.round((Date.now() - started) / 1000),
  params: { users: N, bags: M, pt02Users: P },
  pools: Object.fromEntries(Object.entries(pools).map(([k, v]) => [k, v.length])),
  stations: Object.fromEntries(Object.entries(stations).map(([k, s]) => [k, { id: s.id, bags: s.bags }])),
})

console.log(`造数完成：用户 ${Object.values(pools).flat().length} 人，站点 ${STATION_SPECS.length} 个，耗时 ${Math.round((Date.now() - started) / 1000)} s。`)
console.log('产出：tests/.local/perf/{users,bags,spike,borrow,read,admin}.csv、context.json（令牌与手机号仅在 .local，不打印）。')
