#!/usr/bin/env node
// 从 JMeter jtl（CSV）独立重算取样统计，用于与 JMeter 自身报告交叉核对（任务书 T3 §3：差 > 5% 需解释）。
// 用法：node tests/perf/p95.mjs <file.jtl> [--warmup-s 10] [--json out.json] [--write-filtered out.jtl]
//   --warmup-s：从首个取样起算，前 N 秒的取样不计入（预热）；窗口吞吐按计入取样的首尾时间计算。
//   --write-filtered：把计入的取样另存为 jtl（供 JMeter `-g` 生成报告做交叉核对）。
import { readFileSync, writeFileSync } from 'node:fs'

// 独立实现（不依赖 lib.mjs，避免导入时连接环境）：最近秩法分位数
function percentile(sortedAsc, p) {
  if (sortedAsc.length === 0) return null
  const idx = Math.min(sortedAsc.length - 1, Math.max(0, Math.ceil((p / 100) * sortedAsc.length) - 1))
  return sortedAsc[idx]
}

function parseArgs(list) {
  const out = {}
  for (let i = 0; i < list.length; i += 1) {
    const key = list[i].replace(/^--/, '')
    const next = list[i + 1]
    if (next === undefined || next.startsWith('--')) out[key] = true
    else {
      out[key] = next
      i += 1
    }
  }
  return out
}

const argv = process.argv.slice(2)
const file = argv[0]
if (!file || file.startsWith('--')) throw new Error('用法：node tests/perf/p95.mjs <file.jtl> [--warmup-s 10] [--json out.json] [--write-filtered out.jtl]')
const args = parseArgs(argv.slice(1))
const warmupS = Number(args['warmup-s'] ?? 0)

// RFC 4180 风格：支持引号包裹、"" 转义、字段内换行
export function parseCsv(text) {
  const rows = []
  let row = []
  let field = ''
  let quoted = false
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i]
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"'
          i += 1
        } else quoted = false
      } else field += c
      continue
    }
    if (c === '"') quoted = true
    else if (c === ',') {
      row.push(field)
      field = ''
    } else if (c === '\n') {
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else if (c !== '\r') field += c
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field)
    rows.push(row)
  }
  return rows
}

const csvCell = (v) => {
  const s = v === undefined || v === null ? '' : String(v)
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
}

const rows = parseCsv(readFileSync(file, 'utf8'))
const [header, ...body] = rows
const col = Object.fromEntries(header.map((h, i) => [h, i]))
for (const need of ['timeStamp', 'elapsed', 'label', 'responseCode', 'success']) {
  if (col[need] === undefined) throw new Error(`jtl 缺少列 ${need}（请确认 jmeter.save.saveservice 默认 CSV 格式）`)
}

const all = body.map((r, idx) => ({
  raw: r,
  ts: Number(r[col.timeStamp]),
  elapsed: Number(r[col.elapsed]),
  label: r[col.label],
  code: r[col.responseCode],
  success: r[col.success] === 'true',
  biz: col.bizCode === undefined ? undefined : r[col.bizCode],
  idx,
}))
if (all.length === 0) throw new Error('jtl 没有取样')

const t0 = Math.min(...all.map((x) => x.ts))
const measured = all.filter((x) => x.ts >= t0 + warmupS * 1000)
const winStart = Math.min(...measured.map((x) => x.ts))
const winEnd = Math.max(...measured.map((x) => x.ts + x.elapsed))
const windowS = (winEnd - winStart) / 1000

const stats = (list) => {
  const ms = list.map((x) => x.elapsed).sort((a, b) => a - b)
  const errors = list.filter((x) => !x.success).length
  const bizCodes = {}
  if (col.bizCode !== undefined) for (const x of list) bizCodes[x.biz ?? ''] = (bizCodes[x.biz ?? ''] ?? 0) + 1
  return {
    samples: list.length,
    errors,
    errorRate: list.length ? Number((errors / list.length).toFixed(4)) : null,
    min: ms[0] ?? null,
    p50: percentile(ms, 50),
    p90: percentile(ms, 90),
    p95: percentile(ms, 95),
    p99: percentile(ms, 99),
    max: ms.at(-1) ?? null,
    mean: ms.length ? Number((ms.reduce((a, b) => a + b, 0) / ms.length).toFixed(1)) : null,
    throughputPerS: windowS > 0 ? Number((list.length / windowS).toFixed(2)) : null,
    responseCodes: Object.fromEntries(Object.entries(list.reduce((m, x) => {
      m[x.code] = (m[x.code] ?? 0) + 1
      return m
    }, {}))),
    ...(col.bizCode === undefined ? {} : { bizCodes }),
  }
}

const labels = {}
for (const label of [...new Set(measured.map((x) => x.label))].sort()) {
  labels[label] = stats(measured.filter((x) => x.label === label))
}
const summary = {
  file,
  warmupS,
  totalSamples: all.length,
  measuredSamples: measured.length,
  windowStart: new Date(winStart).toISOString(),
  windowEnd: new Date(winEnd).toISOString(),
  windowS: Number(windowS.toFixed(2)),
  overall: stats(measured),
  labels,
}

console.log(`文件：${file}（取样 ${all.length}，计入 ${measured.length}，预热 ${warmupS} s，窗口 ${summary.windowS} s）`)
console.log('| 标签 | 样本 | 错误率 | 吞吐/s | P50 | P90 | P95 | P99 | 最大 |')
console.log('| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |')
for (const [label, s] of Object.entries(labels)) {
  console.log(`| ${label} | ${s.samples} | ${s.errorRate} | ${s.throughputPerS} | ${s.p50} | ${s.p90} | ${s.p95} | ${s.p99} | ${s.max} |`)
}
if (args.json) writeFileSync(args.json, `${JSON.stringify(summary, null, 2)}\n`, 'utf8')
if (args['write-filtered']) {
  const lines = [header, ...measured.map((x) => x.raw)].map((r) => r.map(csvCell).join(','))
  writeFileSync(args['write-filtered'], `${lines.join('\n')}\n`, 'utf8')
}
