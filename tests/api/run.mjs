// T1 接口回归（SDS 12.5）：node tests/api/run.mjs [--only=模块片段[,…]] [--publish]
//   --only   只跑指定模块（如 --only=订单,回收；00-准备 总是先跑）。含 --only 时不自动跑 15-巡检，需显式列出。
//   --publish 把最终证据与 summary.json、cases.md 复制到 文档/测试附件/2026-11-03/api/（超 3 MB 则只留失败用例与各模块各一例）。
// 退出码：全部用例通过 且 端点三方比对一致（endpoints.json / 文档/openapi.json / 运行中的 /v3/api-docs）且 巡检无违例 → 0，否则 1。
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createRecorder } from './lib/evidence.mjs'
import { BASE_URL, ROOT } from './lib/env.mjs'
import { observed as caseObserved } from './cases/_common.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const CASES = join(HERE, 'cases')
const PUBLISH_DIR = join(ROOT, '文档', '测试附件', '2026-11-03', 'api')
const HTTP_METHODS = ['get', 'post', 'put', 'delete', 'patch']

const argv = process.argv.slice(2)
const onlyArg = argv.find((a) => a.startsWith('--only='))
const only = onlyArg ? onlyArg.slice('--only='.length).split(',').map((s) => s.trim()).filter(Boolean) : null
const publish = argv.includes('--publish')

const files = readdirSync(CASES).filter((f) => /^\d{2}-.+\.mjs$/.test(f)).sort()
const selected = files.filter((f) => {
  if (f.startsWith('00-')) return true
  if (!only) return true
  return only.some((o) => f.startsWith(o) || f.slice(3, -4).includes(o))
})

const rec = createRecorder('api')
const world = { startedAt: Date.now() }
const expected = JSON.parse(readFileSync(join(HERE, 'endpoints.json'), 'utf8'))
const expectedSet = new Set(expected)

console.log(`证据目录：${rec.dir}`)
console.log(`模块：${selected.map((f) => basename(f, '.mjs')).join('、')}`)

// 用例按登记顺序串行执行（模块里 c(...) 可不 await；共享变量依赖此顺序）
let tail = Promise.resolve()
const caseFn = (id, title, fn, opts) => {
  const p = tail.then(() => rec.runCase(id, title, fn, opts))
  tail = p.catch(() => {})
  return p
}
for (const f of selected) {
  const mod = await import(pathToFileURL(join(CASES, f)).href)
  const started = Date.now()
  await mod.default({ case: caseFn, world, dir: rec.dir })
  await tail
  console.log(`  ${basename(f, '.mjs')} 完成，用时 ${Math.round((Date.now() - started) / 1000)} 秒`)
}

// ---- 端点三方比对 ----
async function endpointsOf(doc) {
  const set = new Set()
  for (const [p, ops] of Object.entries(doc.paths ?? {})) {
    for (const m of Object.keys(ops)) if (HTTP_METHODS.includes(m)) set.add(`${m.toUpperCase()} ${p}`)
  }
  return set
}
const openapiFile = JSON.parse(readFileSync(join(ROOT, '文档', 'openapi.json'), 'utf8'))
let live = null
let liveError = null
try {
  const res = await fetch(`${BASE_URL}/v3/api-docs`, { signal: AbortSignal.timeout(10_000) })
  live = await res.json()
} catch (e) {
  liveError = String(e?.message ?? e)
}
const openapiSet = await endpointsOf(openapiFile)
const liveSet = live ? await endpointsOf(live) : new Set()
const diff = (a, b) => [...a].filter((x) => !b.has(x)).sort()
const endpointCheck = {
  expected: expected.length,
  openapiFile: openapiSet.size,
  liveApiDocs: live ? liveSet.size : null,
  liveError,
  missingInOpenapiFile: diff(expectedSet, openapiSet),
  extraInOpenapiFile: diff(openapiSet, expectedSet),
  missingInLive: live ? diff(expectedSet, liveSet) : null,
  extraInLive: live ? diff(liveSet, expectedSet) : null,
}
const endpointCheckOk = expected.length === 57 && endpointCheck.missingInOpenapiFile.length === 0 &&
  endpointCheck.extraInOpenapiFile.length === 0 && live !== null &&
  endpointCheck.missingInLive.length === 0 && endpointCheck.extraInLive.length === 0

// ---- 汇总 ----
const summary = rec.finish()
const covered = new Set(summary.endpoints)
const endpointsCovered = expected.filter((e) => covered.has(e)).length
const uncovered = expected.filter((e) => !covered.has(e))
const strays = summary.endpoints.filter((e) => !expectedSet.has(e))
const consistency = world.consistency ?? { ran: false }
const merged = {
  ...summary,
  endpointsCovered,
  endpointsExpected: expected.length,
  uncoveredEndpoints: uncovered,
  endpointsNotInManifest: strays,
  endpointCheck,
  endpointCheckOk,
  consistency,
  notCovered: world.notCovered ?? [],
  observed: { ...(world.observed ?? {}), serialCollisions: caseObserved.serialCollisions },
}
writeFileSync(join(rec.dir, 'summary.json'), `${JSON.stringify(merged, null, 2)}\n`)

// ---- cases.md（由证据 JSON 生成） ----
const caseFiles = readdirSync(rec.dir).filter((f) => f.endsWith('.json') && f !== 'summary.json').sort()
const rows = caseFiles.map((f) => JSON.parse(readFileSync(join(rec.dir, f), 'utf8')))
const esc = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ')
const md = [
  '# 接口回归用例一览（SEMS v1.0.0，T1）',
  '',
  `由 \`tests/api/run.mjs\` 生成；证据目录 \`${basename(rec.dir)}\`。结果：通过 ${merged.passed} / 失败 ${merged.failed} / 用例 ${merged.cases}；端点覆盖 ${endpointsCovered} / ${expected.length}。`,
  '',
  '| 用例 | 标题 | 端点 | 结果 | 断言数 |',
  '| --- | --- | --- | --- | --- |',
  ...rows.map((r) => `| ${esc(r.id)} | ${esc(r.title)} | ${esc([].concat(r.endpoint ?? '—').join('<br>'))} | ${r.pass ? '通过' : '**失败**'} | ${r.assertions.length} |`),
  '',
]
writeFileSync(join(rec.dir, 'cases.md'), md.join('\n'), 'utf8')

console.log(`\n用例 ${merged.cases}，通过 ${merged.passed}，失败 ${merged.failed}；端点覆盖 ${endpointsCovered}/${expected.length}；端点三方比对 ${endpointCheckOk ? '一致' : '不一致'}；巡检 ${consistency.ran ? (consistency.clean ? '无违例' : '有违例') : '未执行'}`)

// ---- 精选发布 ----
if (publish) {
  mkdirSync(PUBLISH_DIR, { recursive: true })
  const dirSize = (d) => readdirSync(d).reduce((s, f) => s + statSync(join(d, f)).size, 0)
  const evDest = join(PUBLISH_DIR, 'evidence')
  rmSync(evDest, { recursive: true, force: true })
  const limit = 3 * 1024 * 1024
  if (dirSize(rec.dir) <= limit) {
    cpSync(rec.dir, evDest, { recursive: true })
  } else {
    mkdirSync(evDest, { recursive: true })
    const keep = new Set(rows.filter((r) => !r.pass).map((r) => r.id))
    const seenModule = new Set()
    for (const r of rows) {
      const mod = r.id.split('-')[1]
      if (!seenModule.has(mod)) { seenModule.add(mod); keep.add(r.id) }
    }
    for (const f of caseFiles) {
      const r = JSON.parse(readFileSync(join(rec.dir, f), 'utf8'))
      if (keep.has(r.id)) cpSync(join(rec.dir, f), join(evDest, f))
    }
    cpSync(join(rec.dir, 'summary.json'), join(evDest, 'summary.json'))
  }
  cpSync(join(rec.dir, 'summary.json'), join(PUBLISH_DIR, 'summary.json'))
  cpSync(join(rec.dir, 'cases.md'), join(PUBLISH_DIR, 'cases.md'))
  console.log(`已发布到 ${PUBLISH_DIR}（证据 ${(dirSize(evDest) / 1024).toFixed(0)} KB）`)
}

const ok = merged.failed === 0 && endpointCheckOk && endpointsCovered === expected.length &&
  (!consistency.ran || consistency.clean) && (!only || rows.length > 0)
process.exitCode = ok ? 0 : 1
if (!ok) console.log('结果：未通过（见 summary.json）')
