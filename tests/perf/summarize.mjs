#!/usr/bin/env node
// 汇总一次运行目录（tests/perf/results/<run>/，递归读取）为 summary.md。只读输入文件，结论只来自这些文件。
// 用法：node tests/perf/summarize.mjs <运行目录> [--cpu-mode unlimited|2core]
import { readdirSync, readFileSync, statSync, writeFileSync, existsSync } from 'node:fs'
import { join, relative } from 'node:path'

const argv = process.argv.slice(2)
const run = argv[0]
if (!run) throw new Error('用法：node tests/perf/summarize.mjs <运行目录> [--cpu-mode unlimited|2core]')
const cpuMode = argv[argv.indexOf('--cpu-mode') + 1] ?? 'unlimited'
const labelArg = argv.indexOf('--label') >= 0 ? argv[argv.indexOf('--label') + 1] : undefined
const modeLabel = labelArg ?? (cpuMode === '2core' ? '限 2 逻辑核' : '不限核')

// 名称含 attempt 的目录是被判定为无效的尝试（如连接耗尽、重跑前的结果），保留作证据但不计入汇总
const excluded = []
const walk = (dir) => readdirSync(dir).flatMap((n) => {
  const p = join(dir, n)
  if (statSync(p).isDirectory()) {
    if (n.includes('attempt')) { excluded.push(p); return [] }
    return walk(p)
  }
  return [p]
})
const files = walk(run)
const rel = (f) => relative(run, f).replaceAll('\\', '/')
const jsonFiles = (re) => files.filter((f) => re.test(rel(f))).map((f) => ({ file: rel(f), data: JSON.parse(readFileSync(f, 'utf8')) }))
const yn = (b) => (b ? '通过' : '**未通过**')
const out = []
const line = (s = '') => out.push(s)

line(`# T3 性能测试汇总（${modeLabel}）`)
line()
line(`运行目录：\`${run.replaceAll('\\', '/').split('/').slice(-1)[0]}\`；生成：${new Date().toISOString()}`)
line()

// ---------- PT-01 两轮（Node） ----------
const pt01 = jsonFiles(/pt01-(spike|01b)\.json$/)
line('## PT-01 / PT-01b（C-21 两轮口径，HTTP 层）')
line()
if (pt01.length === 0) line('未执行。')
else {
  line('| 文件 | 变体 | 袋数 | 用户 | 首轮成功 | 首轮码分布 | 首轮 P50/P95/P99 (ms) | 第二轮 尝试/成功 | 累计 | 终态 IDLE | 终态 Redis | 断言 |')
  line('| --- | --- | ---: | ---: | ---: | --- | --- | --- | ---: | ---: | ---: | --- |')
  for (const { file, data: d } of pt01) {
    const l = d.round1.latency
    line(`| ${file} | ${d.variant} | ${d.bags} | ${d.users} | ${d.round1.successes} | \`${JSON.stringify(d.round1.codes)}\` | ${l.p50}/${l.p95}/${l.p99} | ${d.round2.attempted}/${d.round2.successes} | ${d.final.total} | ${d.final.idle} | ${d.final.redis} | ${yn(d.passed)}（失败 ${d.checks.filter((c) => !c.pass).length}） |`)
  }
  line()
  for (const { file, data: d } of pt01) {
    const bad = d.checks.filter((c) => !c.pass)
    if (bad.length) line(`- \`${file}\` 未通过项：${bad.map((c) => `${c.name} ${JSON.stringify(c.detail ?? '')}`).join('；')}`)
  }
  line()
}

// ---------- PT-01b 定时对账核对 ----------
const rec = jsonFiles(/pt01b-reconcile\.json$/)
line('## PT-01b 定时对账（NFR-REL-04，C-13，等待上限自 PT-01b 结束起算）')
line()
if (rec.length === 0) line('未执行。')
else {
  line('| 站点 | 收敛 | 收敛机制 | 等待 (s) / 上限 (s) | 轮询次数 | 末次 DB IDLE / Redis | 日志证据（首条） | 断言 |')
  line('| ---: | --- | --- | --- | ---: | --- | --- | --- |')
  for (const { data: d } of rec) {
    line(`| ${d.stationId} | ${d.converged ? '是' : '否'} | ${d.mechanism} | ${d.waitedS} / ${d.waitLimitS} | ${d.polls} | ${d.lastPoll.idle} / ${d.lastPoll.redis} | \`${(d.correctionLines[0] ?? '无').slice(0, 140)}\` | ${yn(d.passed)} |`)
  }
  line()
}

// ---------- JMeter 首轮核对 ----------
const sc = jsonFiles(/spike-check\.json$/)
line('## PT-01 首轮（JMeter 版，borrow-spike.jmx，同一时刻 N 人）')
line()
if (sc.length === 0) line('未执行。')
else {
  line('| 来源 | 成功 | 业务码分布 | DB IDLE | 断言 |')
  line('| --- | ---: | --- | ---: | --- |')
  for (const { file, data: d } of sc) line(`| ${file} | ${d.successes} | \`${JSON.stringify(d.codes)}\` | ${d.idle} | ${yn(d.passed)} |`)
  line()
}

// ---------- PT-02 / 03 / 04 ----------
const pc = jsonFiles(/pt-concurrency\.json$/)
line('## PT-02 / PT-03 / PT-04（并发场景）')
line()
line('PT-02a 允许其余响应为 4001/4002/4003；PT-02b 允许 4001/4002，其中 4001 表示读取袋时该袋已被其他并发请求取走。')
line()
if (pc.length === 0) line('未执行。')
for (const { file, data: d } of pc) {
  line(`来源：\`${file}\`，总判定：${yn(d.passed)}`)
  line()
  line('| 断言 | 结果 | 说明 |')
  line('| --- | --- | --- |')
  for (const c of d.checks) {
    const legacyPt02a = c.advisory && /PT02A/i.test(c.name)
    const displayName = legacyPt02a
      ? c.name.replace(/^PT02A：.*/, 'PT02A：旧版“其余全部 4002”口径（SDS 12.4 rc.8 已替代，仅作历史对照）')
      : c.name
    const res = c.advisory
      ? (c.pass ? '符合（advisory）' : legacyPt02a ? '旧版口径历史对照（advisory，不影响当前判定）' : '口径差异（advisory，待裁决）')
      : yn(c.pass)
    line(`| ${displayName} | ${res} | \`${c.detail === undefined ? '' : JSON.stringify(c.detail)}\` |`)
  }
  line()
}

// ---------- 取袋结果核对 ----------
const bc = jsonFiles(/borrow-check\.json$/)
if (bc.length) {
  line('## 取袋-撤回循环 结果核对')
  line()
  line('| 来源 | 取样 | 失败取样 | 撤回后 IDLE / 袋数 | 残留 DELIVERING | 断言 |')
  line('| --- | ---: | ---: | --- | ---: | --- |')
  for (const { file, data: d } of bc) line(`| ${file} | ${d.samples} | ${d.failed} | ${d.idle} / ${d.bags} | ${d.delivering} | ${yn(d.passed)} |`)
  line()
}

// ---------- JMeter 取样统计（p95.mjs 从 jtl 重算） ----------
const p95s = jsonFiles(/p95\.json$/)
line('## JMeter 取样统计（p95.mjs 从 jtl 重算，预热已剔除；错误率含业务拒绝）')
line()
if (p95s.length === 0) line('未执行。')
else {
  line('| 来源 | 标签 | 样本 | 错误率 | 吞吐/s | P50 | P90 | P95 | P99 | 最大 |')
  line('| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |')
  for (const { file, data: d } of p95s) {
    for (const [label, s] of Object.entries(d.labels)) {
      line(`| ${file} | ${label} | ${s.samples} | ${s.errorRate} | ${s.throughputPerS} | ${s.p50} | ${s.p90} | ${s.p95} | ${s.p99} | ${s.max} |`)
    }
  }
  line()
  for (const { file, data: d } of p95s) {
    for (const [label, s] of Object.entries(d.labels)) {
      if (s.bizCodes) line(`- \`${file}\` ${label} 业务码：\`${JSON.stringify(s.bizCodes)}\`；HTTP：\`${JSON.stringify(s.responseCodes)}\``)
    }
  }
  line()
}

// ---------- 交叉核对：JMeter 报告 95 分位（pct2）vs p95.mjs ----------
const reports = files.filter((f) => /report[\\/]statistics\.json$/.test(f))
line('## 交叉核对：JMeter 报告 95 分位 vs p95.mjs（差 > 5% 须解释）')
line()
if (reports.length === 0) line('未生成 JMeter 报告。')
else {
  line('| 报告 | 标签 | JMeter pct2(95%) | p95.mjs P95 | 相对差 |')
  line('| --- | --- | ---: | ---: | ---: |')
  for (const f of reports) {
    const stats = JSON.parse(readFileSync(f, 'utf8'))
    const p95File = join(f, '..', '..', 'p95.json')
    const mine = existsSync(p95File) ? JSON.parse(readFileSync(p95File, 'utf8')) : null
    for (const [label, s] of Object.entries(stats)) {
      if (label === 'Total') continue
      const mineP95 = mine?.labels?.[label]?.p95
      const diff = mineP95 && s.pct2ResTime ? `${(((s.pct2ResTime - mineP95) / mineP95) * 100).toFixed(1)}%` : 'n/a'
      line(`| ${rel(join(f, '..', '..'))} | ${label} | ${s.pct2ResTime} | ${mineP95 ?? 'n/a'} | ${diff} |`)
    }
  }
  line()
}

// ---------- 资源峰值（docker stats 每 5 s 采样） ----------
const statsFile = files.find((f) => /docker-stats\.csv$/.test(f))
line('## 中间件与后端资源峰值（docker stats 与 JVM 每 5 s 采样）')
line()
if (!statsFile) line('未采样。')
else {
  const rows = readFileSync(statsFile, 'utf8').split(/\r?\n/).slice(1).filter(Boolean).map((l) => l.split(','))
  const byName = {}
  const jvm = { samples: 0, threadsMax: 0, rssMaxMiB: 0 }
  for (const [, name, cpu, mem] of rows) {
    if (name === 'sems-backend-java') {
      jvm.samples += 1
      jvm.threadsMax = Math.max(jvm.threadsMax, Number(String(cpu).replace('threads=', '')) || 0)
      jvm.rssMaxMiB = Math.max(jvm.rssMaxMiB, Number(String(mem).replace(/^rss=|MiB$/g, '')) || 0)
      continue
    }
    if (!name || !cpu) continue
    const c = Number(String(cpu).replace('%', ''))
    byName[name] ??= { cpuMax: 0, memLast: mem, samples: 0 }
    byName[name].samples += 1
    if (c > byName[name].cpuMax) byName[name].cpuMax = c
    byName[name].memLast = mem
  }
  line('| 进程 | 样本 | CPU 峰值（占 16 逻辑核的百分比，docker 口径） | 内存（末次采样） |')
  line('| --- | ---: | ---: | --- |')
  for (const [name, v] of Object.entries(byName)) line(`| ${name} | ${v.samples} | ${v.cpuMax.toFixed(1)}% | ${v.memLast} |`)
  line(`| sems-backend-java（8083） | ${jvm.samples} | 见 Windows 进程亲和性设置 | 线程峰值 ${jvm.threadsMax}，RSS 峰值 ${jvm.rssMaxMiB} MiB |`)
  line()
}

// ---------- 数据库连接占用（prod-like 组：sems_app 会话数，用于核对 Hikari 池大小） ----------
const connFile = files.find((f) => /db-connections\.csv$/.test(f))
if (connFile) {
  const vals = readFileSync(connFile, 'utf8').split(/\r?\n/).slice(1).filter(Boolean).map((l) => Number(l.split(',')[1])).filter((v) => Number.isFinite(v))
  const peak = vals.length ? Math.max(...vals) : null
  line('## 数据库会话占用（sems_app，每秒采样；Hikari 池大小核对）')
  line()
  line(`- 采样 ${vals.length} 次；峰值 ${peak} 个会话。HikariCP 不在 INFO 日志中打印池配置，故以会话峰值佐证：峰值超过 10 即说明池大于默认值 10，达到 20 即与 prod 同款的 maximum-pool-size=20 一致。计数含 Node 脚本 \`sql()\` 的短连接（+1~2）。`)
  line()
}

// ---------- PT-05（回收与确认遗失并发） ----------
const p5 = jsonFiles(/pt05\.json$/)
line('## PT-05（回收与确认遗失并发，夹具直改库）')
line()
if (p5.length === 0) line('未执行。')
for (const { file, data: d } of p5) {
  line(`来源：\`${file}\`，完成 ${d.completed}/${d.rounds} 轮，总判定：${yn(d.passed)}`)
  line()
  line(`- 终态分类：A（回收先提交）${d.tally.A}；B（遗失先提交，回收路由 T08 找回，两者都成功）${d.tally.B}；C-lost（遗失胜，回收败）${d.tally['C-lost']}；ILLEGAL ${d.tally.ILLEGAL}`)
  line(`- 错误码组合：\`${JSON.stringify(d.codePairs)}\`；一致性巡检违例 ${d.consistency.violations}`)
  line(`- 夹具：${d.fixture}`)
  line()
  line('| 断言 | 结果 | 说明 |')
  line('| --- | --- | --- |')
  for (const c of d.checks) {
    const res = c.advisory ? (c.pass ? '符合 SDS（advisory）' : '口径差异（advisory，待裁决）') : yn(c.pass)
    line(`| ${c.name} | ${res} | \`${c.detail === undefined ? '' : JSON.stringify(c.detail).slice(0, 300)}\` |`)
  }
  line()
}

// ---------- PT-01c（Redis 停止） ----------
const p1c = jsonFiles(/pt01c\.json$/)
line('## PT-01c（Redis 停止后的首轮）')
line()
if (p1c.length === 0) line('未执行。')
for (const { file, data: d } of p1c) {
  const b = d.burst
  line(`来源：\`${file}\`，总判定：${yn(d.passed)}`)
  line()
  if (!b.latency) {
    line(`- 首轮未执行：${b.aborted ?? '原因未知'}`)
    line()
    continue
  }
  line(`- 首轮（Redis 停止）：成功 ${b.successes}，码分布 \`${JSON.stringify(b.codes)}\`，耗时 ${b.startedAt} → ${b.finishedAt}，HTTP P50/P95/P99 ${b.latency.p50}/${b.latency.p95}/${b.latency.p99} ms`)
  line(`- 终态：IDLE ${d.verify.idle}，订单 ${d.verify.orders}，巡检违例 ${d.verify.consistency.violations}；Redis PING ${d.verify.redisPong ? 'PONG' : '不可达'}；验证码接口 code=${d.verify.captchaCode}`)
  line(`- 日志窗口：Redis 降级 WARN ${d.logWindow.redisUnavailableWarnLines} 行，ERROR ${d.logWindow.errorLines} 行`)
  line()
  line('| 断言 | 结果 | 说明 |')
  line('| --- | --- | --- |')
  for (const c of [...b.checks, ...d.checks]) {
    const res = c.advisory ? (c.pass ? '符合（advisory）' : '待裁决（advisory）') : yn(c.pass)
    line(`| ${c.name} | ${res} | \`${c.detail === undefined ? '' : JSON.stringify(c.detail)}\` |`)
  }
  line()
}

line('## 已排除的无效尝试（保留证据，不计入上表）')
line()
if (excluded.length === 0) line('无。')
for (const p of excluded) line(`- \`${rel(p)}\``)
line()

const md = out.join('\n')
writeFileSync(join(run, 'summary.md'), `${md}\n`, 'utf8')
console.log(`已写入 ${join(run, 'summary.md')}`)
