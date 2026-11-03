// T2 安全测试入口：node tests/api/security/run-security.mjs
// 默认指向 8082 实例 + Redis 库 1（与 T1 的 8080/库 0 隔离）。两个变量必须同时使用；指向 8080 或库 0 时拒绝运行。
// 退出码：0 = 全部用例通过（所有安全控制按设计生效）；1 = 存在失败用例（见证据目录 summary.json）；2 = 环境不符合要求。
process.env.SEMS_BASE_URL ??= 'http://127.0.0.1:8082'
process.env.SEMS_REDIS_DB ??= '1'

const { BASE_URL, REDIS_DB } = await import('../lib/env.mjs')
const { createRecorder } = await import('../lib/evidence.mjs')
const { readFileSync, readdirSync, writeFileSync, existsSync } = await import('node:fs')
const { join } = await import('node:path')

if (new URL(BASE_URL).port === '8080' || REDIS_DB === '0') {
  console.error('拒绝运行：T2 只允许连接 8082 实例与 Redis 库 1（8080/库 0 属于 T1）。')
  process.exit(2)
}

const authz = await import('./cases/authz.mjs')
const session = await import('./cases/session.mjs')
const input = await import('./cases/input.mjs')
const abuse = await import('./cases/abuse.mjs')
const exposure = await import('./cases/exposure.mjs')
const realtime = await import('./cases/realtime.mjs')
const supplement = await import('./cases/supplement.mjs')
const ctxMod = await import('./cases/context.mjs')

const rec = createRecorder('security')
const started = Date.now()
const notes = { matrix: null, skipped: [], moduleErrors: [] }

// 单模块失败不影响其他模块：记录为一条失败用例
async function guard(label, fn) {
  try {
    return await fn()
  } catch (e) {
    console.error(`模块 ${label} 执行失败：${String(e?.message ?? e).slice(0, 300)}`)
    notes.moduleErrors.push({ module: label, error: String(e?.message ?? e).slice(0, 300) })
    await rec.runCase(`MODULE-${label}`, `模块 ${label} 未能完整执行`, async (ctx) => {
      ctx.expectTrue('模块执行完成', false)
      throw e
    })
    return null
  }
}

const world = await guard('fixtures', () => ctxMod.buildWorld())
if (!world) {
  rec.finish({ note: '夹具构建失败，后续模块未执行', moduleErrors: notes.moduleErrors })
  process.exit(1)
}

const a = await guard('ST-01/02', () => authz.run(rec, world))
notes.matrix = a?.matrix ?? null
await guard('ST-03/04', () => session.run(rec, world))
await guard('ST-05', () => input.runST05(rec, world))
await guard('ST-06', () => input.runST06(rec, world))
await guard('ST-07', () => abuse.run(rec, world))
const e = await guard('ST-08/09', () => exposure.run(rec, world))
notes.skipped.push(...(e?.skipped ?? []))
await guard('ST-10', () => realtime.run(rec, world))
await guard('SUP', () => supplement.run(rec, world))

// ---------- 汇总 ----------
const dir = rec.dir
const files = readdirSync(dir).filter((f) => f.endsWith('.json') && f !== 'summary.json')
const groups = {}
let total = 0
let passed = 0
for (const f of files) {
  const j = JSON.parse(readFileSync(join(dir, f), 'utf8'))
  total += 1
  if (j.pass) passed += 1
  const g = /^(ST-\d\d|SUP|MODULE)/.exec(j.id)?.[1] ?? 'OTHER'
  groups[g] ??= { cases: 0, passed: 0, failed: [] }
  groups[g].cases += 1
  if (j.pass) groups[g].passed += 1
  else groups[g].failed.push(j.id)
}

// 角色矩阵结果表（Markdown）
const cellOk = (c) => (typeof c === 'string' ? c : '')
if (notes.matrix) {
  const lines = [
    '# ST-01 角色矩阵实际结果（自动生成，源：tests/api/security/role-matrix.json）',
    '',
    '单元格格式 `HTTP状态/业务码`；「不符」表示与期望不一致。期望：允许身份 → 不得为 1001/2001；不允许的已登录身份 → 403/2001；匿名 → 401/1001。',
    '',
    '| 编号 | 方法 路径 | 基线角色 | 匿名 | 用户 | 站管 | 平台 |',
    '| --- | --- | --- | --- | --- | --- | --- |',
    ...notes.matrix.map((m) => `| ${m.id} | ${m.method} ${m.path} | ${m.baseline} | ${cellOk(m.cells.ANON)} | ${cellOk(m.cells.USER)} | ${cellOk(m.cells.STATION_ADMIN)} | ${cellOk(m.cells.PLATFORM_ADMIN)} |`),
    '',
  ]
  writeFileSync(join(dir, 'role-matrix-result.md'), lines.join('\n'), 'utf8')
}

// 证据脱敏后处理：11 位手机号（1[3-9]）统一为前三后四掩码（本人资料亦按此处理；口令、令牌已由 evidence.mjs 打码）
const PHONE = /\b(1[3-9]\d)\d{4}(\d{4})\b/g
for (const f of readdirSync(dir)) {
  const p = join(dir, f)
  const text = readFileSync(p, 'utf8')
  const masked = text.replace(PHONE, '$1****$2')
  if (masked !== text) writeFileSync(p, masked, 'utf8')
}

const summary = rec.finish({
  runner: 'tests/api/security/run-security.mjs',
  baseUrl: BASE_URL,
  redisDb: REDIS_DB,
  nodeVersion: process.version,
  durationSec: Math.round((Date.now() - started) / 1000),
  casesCounted: total,
  casesPassed: passed,
  groups,
  matrixCells: notes.matrix ? notes.matrix.reduce((n, m) => n + Object.values(m.cells).length, 0) : 0,
  skipped: notes.skipped,
  moduleErrors: notes.moduleErrors,
  observedResponses: ctxMod.observed.length,
})

console.log(`证据目录：${dir}`)
console.log(`用例 ${summary.cases}（脚本记录 ${total}，通过 ${passed}，失败 ${summary.failed}）`)
for (const [g, v] of Object.entries(groups)) console.log(`${g}: ${v.passed}/${v.cases}${v.failed.length ? ' 失败：' + v.failed.join(', ') : ''}`)
if (existsSync(join(dir, 'role-matrix-result.md'))) console.log('角色矩阵结果：role-matrix-result.md')
process.exit(summary.failed === 0 && notes.moduleErrors.length === 0 ? 0 : 1)
