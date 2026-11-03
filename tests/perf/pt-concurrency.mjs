// PT-02 / PT-03 / PT-04（同袋、同用户额度、同幂等键的并发场景，Node 实现）。
//   PT-02a：同一只袋，pt02 池 P 人并发（库存键为真实值 1，闸门先拦截）。现行 SDS 12.4 rc.8 允许其余为 4001/4002/4003。
//     下方 advisory 保留旧版"其余全部 4002"断言，仅作历史对照；不影响当前硬断言或总判定。
//   PT-02b：同一只袋，P 人并发，库存键改为 50（偏高），让请求穿过闸门、由条件更新裁决 → 其余为 4001（读袋时已被取走）或 4002。
//   PT-03 ：dedicated[0] 先借 1 只，再并发申领 10 只不同的袋 → 成功 2，其余 4004，在持 3。
//   PT-04 ：dedicated[1] 以同一 clientRequestId 并发 5 次 → 同一订单号、1 个订单、库存只净扣 1。
// 用法：node tests/perf/pt-concurrency.mjs [--run <结果目录>]
import './_env.mjs'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { request } from '../api/lib/client.mjs'
import {
  bagStatus, bagsFor, burst, checker, countBy, holdingCount, idleCount, newRunDir, orderCountByRequestId, parseArgs,
  readContext, redisGetNum, redisSetStock, stationOrderCount, stockKey, usersFor, writeJson,
} from './lib.mjs'

const args = parseArgs(process.argv.slice(2))
const ctx = readContext()
const runDir = args.run ?? newRunDir('pt-concurrency')
const ck = checker()
const startedAt = new Date().toISOString()
const pt02Users = usersFor('pt02')
const [dedicatedA, dedicatedB] = usersFor('dedicated')
if (!dedicatedB) throw new Error('用户池 dedicated 不足 2 人，请重新运行 prepare.mjs')

const claim = (token, bagCode, clientRequestId = randomUUID()) =>
  request('POST', '/orders', { token, body: { bagCode, orderType: 'PICKUP', clientRequestId } }).then((r) => ({
    code: r.code,
    ms: r.ms,
    orderNo: r.data?.orderNo ?? null,
  }))

// ---------- PT-02a / PT-02b ----------
async function pt02(key, { forceStock } = {}) {
  const st = ctx.stations[key]
  const bag = bagsFor(key)[0]
  if (forceStock !== undefined) await redisSetStock(st.id, forceStock)
  const redisBefore = await redisGetNum(stockKey(st.id))
  const results = await burst(pt02Users.map((u) => () => claim(u.token, bag)))
  const succ = results.filter((r) => r.code === 0)
  const codes = countBy(results, (r) => String(r.code))
  const others = Object.keys(codes).filter((c) => c !== '0')
  const label = key.toUpperCase()
  console.log(`[${label}] 并发 ${results.length}：成功 ${succ.length}，分布 ${JSON.stringify(codes)}，并发前 Redis=${redisBefore}`)

  ck.check(`${label}：恰 1 人成功`, succ.length === 1, { successes: succ.length })
  const allowedCodes = forceStock === undefined ? ['4001', '4002', '4003'] : ['4001', '4002']
  ck.check(`${label}：其余只为 ${allowedCodes.join('/')}`, others.every((c) => allowedCodes.includes(c)), codes)
  ck.check(`${label}：该袋 DELIVERING（唯一在持）`, (await bagStatus(bag)) === 'DELIVERING', { bagStatus: await bagStatus(bag) })
  ck.check(`${label}：本站订单数 = 1`, (await stationOrderCount(st.id)) === 1)
  if (forceStock === undefined) {
    ck.advisory(`${label}：旧版 SDS 口径"其余全部 4002"（rc.8 已替代，仅作历史对照）`, others.every((c) => c === '4002'), codes)
  } else {
    ck.check(`${label}：其余只为 4001/4002（库存键偏高，4001 表示读袋时已被其他请求取走）`, others.every((c) => ['4001', '4002'].includes(c)), codes)
  }
  return { codes, successes: succ.length, redisBefore, redisAfter: await redisGetNum(stockKey(st.id)), idleAfter: await idleCount(st.id) }
}

const pt02a = await pt02('pt02a')
const pt02b = await pt02('pt02b', { forceStock: 50 })

// ---------- PT-03：同一用户额度 ----------
const pt03Station = ctx.stations.pt03
const pt03Bags = bagsFor('pt03')
const pre = await claim(dedicatedA.token, pt03Bags[0])
ck.check('PT-03 前置：先借 1 只成功', pre.code === 0, { code: pre.code })
const pt03Results = await burst(pt03Bags.slice(1).map((b) => () => claim(dedicatedA.token, b)))
const pt03Succ = pt03Results.filter((r) => r.code === 0).length
const pt03Codes = countBy(pt03Results, (r) => String(r.code))
const pt03Holding = await holdingCount(dedicatedA.userId)
console.log(`[PT-03] 并发 10：成功 ${pt03Succ}，分布 ${JSON.stringify(pt03Codes)}，在持 ${pt03Holding}`)
ck.check('PT-03：成功数 = C-01 − 已持有（2）', pt03Succ === 2, { successes: pt03Succ })
ck.check('PT-03：其余全部 4004', Object.keys(pt03Codes).filter((c) => c !== '0').every((c) => c === '4004'), pt03Codes)
ck.check('PT-03：最终在持数 = 3', pt03Holding === 3, { holding: pt03Holding })

// ---------- PT-04：同一幂等键 ----------
const pt04Station = ctx.stations.pt04
const pt04Bag = bagsFor('pt04')[0]
const sameKey = randomUUID()
const pt04Results = await burst(Array.from({ length: 5 }, () => () => claim(dedicatedB.token, pt04Bag, sameKey)))
const pt04Codes = countBy(pt04Results, (r) => String(r.code))
const orderNos = new Set(pt04Results.filter((r) => r.code === 0).map((r) => r.orderNo))
const pt04Orders = await orderCountByRequestId(sameKey)
const pt04Redis = await redisGetNum(stockKey(pt04Station.id))
console.log(`[PT-04] 并发 5：分布 ${JSON.stringify(pt04Codes)}，订单号种类 ${orderNos.size}，订单数 ${pt04Orders}，Redis=${pt04Redis}`)
ck.check('PT-04：5 次均返回成功（回放同一订单）', pt04Results.every((r) => r.code === 0), pt04Codes)
ck.check('PT-04：同一订单号', orderNos.size === 1, { distinct: orderNos.size })
ck.check('PT-04：只生成 1 个订单', pt04Orders === 1, { orders: pt04Orders })
ck.check('PT-04：Redis 库存只净扣 1（预热 5 → 4）', pt04Redis === 4, { redis: pt04Redis })
ck.check('PT-04：DB IDLE = 4', (await idleCount(pt04Station.id)) === 4)

const result = {
  test: 'PT-02/03/04',
  startedAt,
  finishedAt: new Date().toISOString(),
  pt02a,
  pt02b,
  pt03: { preBorrow: pre.code, codes: pt03Codes, successes: pt03Succ, holding: pt03Holding },
  pt04: { codes: pt04Codes, distinctOrderNos: orderNos.size, orders: pt04Orders, redis: pt04Redis },
  checks: ck.items,
  passed: ck.passed,
}
writeJson(join(runDir, 'pt-concurrency.json'), result)
console.log(`断言 ${ck.items.filter((i) => i.pass).length}/${ck.items.length} 通过（advisory 不计入），结果：${join(runDir, 'pt-concurrency.json')}`)
for (const i of ck.items.filter((x) => !x.pass)) console.log(`  未通过：${i.name} ${i.advisory ? '(advisory)' : ''} ${JSON.stringify(i.detail ?? '')}`)
process.exitCode = ck.passed ? 0 : 1
