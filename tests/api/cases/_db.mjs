// 直连 MySQL（经 docker exec，口令只放进子进程环境变量 MYSQL_PWD，不进命令行、不打印）。
// 仅用于：只读查询、巡检脚本、以及把本轮自己造的订单/调拨明细的时间字段回拨（夹具，需在报告注明）。
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ROOT, readDotEnv } from '../lib/env.mjs'

const CONTAINER = process.env.SEMS_MYSQL_CONTAINER ?? 'sems-v1-mysql'

function mysql(sql, { input } = {}) {
  const pwd = readDotEnv().MYSQL_ROOT_PASSWORD
  const r = spawnSync(
    'docker',
    ['exec', '-i', '-e', 'MYSQL_PWD', CONTAINER, 'mysql', '-uroot', 'sems', '-N', '-B', ...(sql ? ['-e', sql] : [])],
    { input, env: { ...process.env, MYSQL_PWD: pwd }, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  )
  if (r.status !== 0) throw new Error(`mysql 执行失败（exit ${r.status}）：${String(r.stderr).split('\n').filter((l) => !l.includes('Using a password')).join(' ').slice(0, 300)}`)
  return r.stdout.trim()
}

// 只读查询，返回二维数组（字段以 \t 分隔，NULL 为 'NULL'）
export function query(sql) {
  const out = mysql(sql)
  return out === '' ? [] : out.split('\n').map((line) => line.split('\t'))
}

const ORDER_NO = /^OD\d{14}[0-9A-Za-z]{4}$/
const ALLOC_NO = /^AL\d{8}\d{4}$/
const BAG = /^SJB-[SML]-\d{4}-\d{5}-[0-9A-HJ-NP-RT-X]$/

// 夹具：回拨本轮自造订单的取袋时间（C-04 确认遗失需满 14 天）
export function backdateOrderBorrowed(orderNo, days) {
  if (!ORDER_NO.test(orderNo)) throw new Error('非法订单号')
  mysql(`UPDATE bag_order SET borrowed_at = DATE_SUB(borrowed_at, INTERVAL ${Number(days)} DAY) WHERE order_no = '${orderNo}'`)
}

// 夹具：回拨本轮自造调拨明细的出库时间（C-05 在途遗失需满 72 小时，T17 以明细 shipped_at 计时）
export function backdateShipped(allocationNo, bagCode, hours) {
  if (!ALLOC_NO.test(allocationNo) || !BAG.test(bagCode)) throw new Error('非法调拨单号或袋码')
  mysql(`UPDATE allocation_detail d JOIN allocation_order a ON a.id = d.allocation_id SET d.shipped_at = DATE_SUB(d.shipped_at, INTERVAL ${Number(hours)} HOUR) WHERE a.allocation_no = '${allocationNo}' AND d.bag_code = '${bagCode}'`)
}

// 巡检：先设置 @max_holding（C-01），再执行 scripts/consistency-check.sql，返回原始输出（空即无违例）
export function runConsistencyCheck() {
  const sql = readFileSync(join(ROOT, 'scripts', 'consistency-check.sql'), 'utf8')
  return mysql(null, { input: `SET @max_holding=3;\n${sql}` })
}
