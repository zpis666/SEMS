// JMeter 计划结果的核对（jtl + 数据库只读）。
//   --mode spike  ：PT-01 首轮 JMeter 版（borrow-spike.jmx）。成功（bizCode=0）≤ 袋数，其余只为 4001/4002/4003，
//                   DB IDLE = 袋数 − 成功数。
//   --mode borrow ：取袋-撤回循环（borrow-p95.jmx）。全部取样 success=true；撤回后 IDLE = 袋数（残留 DELIVERING 仅作为待核对项）。
// 用法：node tests/perf/spike-check.mjs --mode spike|borrow --jtl <file> --station <key> --out <json>
import './_env.mjs'
import { readFileSync } from 'node:fs'
import { bagsFor, checker, countBy, idleCount, parseArgs, readContext, readCsv, scalar, writeJson, DATA_DIR } from './lib.mjs'
import { join } from 'node:path'

const args = parseArgs(process.argv.slice(2))
const { mode, jtl, station, out } = args
if (!['spike', 'borrow'].includes(mode) || !jtl || !station || !out) {
  throw new Error('用法：node tests/perf/spike-check.mjs --mode spike|borrow --jtl <file> --station <key> --out <json>')
}

// RFC 4180 风格解析（jtl 字段可能含引号）
function parseCsv(text) {
  const rows = []
  let row = []
  let field = ''
  let quoted = false
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i]
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i += 1 } else quoted = false
      } else field += c
      continue
    }
    if (c === '"') quoted = true
    else if (c === ',') { row.push(field); field = '' }
    else if (c === '\n') { row.push(field); rows.push(row); row = []; field = '' }
    else if (c !== '\r') field += c
  }
  if (field.length > 0 || row.length > 0) { row.push(field); rows.push(row) }
  return rows
}

const [header, ...body] = parseCsv(readFileSync(jtl, 'utf8'))
const samples = body.map((cells) => {
  if (cells.length !== header.length) throw new Error(`jtl 列数不一致：期望 ${header.length}，得到 ${cells.length}`)
  return Object.fromEntries(header.map((h, i) => [h, cells[i]]))
})

const ctx = readContext()
const st = ctx.stations[station]
const M = bagsFor(station).length
const ck = checker()
const result = { mode, jtl, station, stationId: st.id, bags: M, samples: samples.length }

if (mode === 'spike') {
  const N = readCsv(join(DATA_DIR, 'spike.csv')).length
  const codes = countBy(samples, (s) => s.bizCode ?? 'NONE')
  const succ = samples.filter((s) => s.bizCode === '0').length
  const others = Object.keys(codes).filter((c) => c !== '0')
  const idle = await idleCount(st.id)
  ck.check('首轮 JMeter：取样数 = 用户数（每人一次）', samples.length === N, { samples: samples.length, users: N })
  ck.check('首轮 JMeter：成功数 ≤ 袋数', succ <= M, { successes: succ, bags: M })
  ck.check('首轮 JMeter：其余仅 4001/4002/4003', others.every((c) => ['4001', '4002', '4003'].includes(c)), codes)
  ck.check('首轮 JMeter：DB IDLE = 袋数 − 成功数', idle === M - succ, { idle, expected: M - succ })
  Object.assign(result, { codes, successes: succ, idle })
} else {
  const failed = samples.filter((s) => s.success !== 'true')
  const idle = await idleCount(st.id)
  const delivering = await scalar(`SELECT COUNT(*) FROM bag WHERE station_id=${Number(st.id)} AND status='DELIVERING'`)
  ck.check('取袋-撤回：全部取样成功（无业务拒绝、无 HTTP 错误）', failed.length === 0, {
    failed: countBy(failed, (s) => `${s.label}:${s.responseCode}`),
  })
  // 测试结束时在途的一次取袋可能尚未撤回，故 IDLE 与残留作为待核对项（advisory），不计入总判定
  ck.advisory('取袋-撤回：测试结束后 IDLE = 袋数', idle === M, { idle, bags: M })
  ck.advisory('取袋-撤回：测试结束后无残留 DELIVERING', delivering === 0, { delivering })
  Object.assign(result, { failed: failed.length, idle, delivering })
}

result.checks = ck.items
result.passed = ck.passed
writeJson(out, result)
console.log(`[${mode} ${station}] 取样 ${samples.length}，${ck.items.filter((i) => i.pass).length}/${ck.items.length} 项通过（advisory 不计入总判定）`)
for (const i of ck.items.filter((x) => !x.pass)) console.log(`  未通过：${i.name}${i.advisory ? '（advisory）' : ''} ${JSON.stringify(i.detail ?? '')}`)
process.exitCode = ck.passed ? 0 : 1
