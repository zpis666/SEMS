// T3 性能测试公共库：造数（经 API）、数据库与 Redis 只读核对（夹具除外）、CSV/JSON 读写、断言记录、分位数。
// 口令只从 deploy/docker/.env 读取后放入子进程环境变量，不出现在命令行、输出或结果文件中。
import './_env.mjs'
import { execFile, spawn } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { ROOT, LOCAL_DIR, ensureDir, readDotEnv } from '../api/lib/env.mjs'
import { call, loginOrThrow, randomPassword, randomPhone, register } from '../api/lib/client.mjs'
import { getAccount } from '../api/lib/accounts.mjs'
import { redisCli } from '../api/lib/captcha.mjs'

const execFileAsync = promisify(execFile)
export const PERF_DIR = dirname(fileURLToPath(import.meta.url))
export const DATA_DIR = join(LOCAL_DIR, 'perf') // gitignore：令牌、手机号、袋码
export const RESULTS_ROOT = join(PERF_DIR, 'results') // gitignore：原始结果
export const MYSQL_CONTAINER = process.env.SEMS_MYSQL_CONTAINER ?? 'sems-v1-mysql'

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// ---------- 参数与目录 ----------

export function parseArgs(argv) {
  const out = {}
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i]
    if (!a.startsWith('--')) throw new Error(`无法识别的参数：${a}`)
    const key = a.slice(2)
    const next = argv[i + 1]
    if (next === undefined || next.startsWith('--')) out[key] = true
    else {
      out[key] = next
      i += 1
    }
  }
  return out
}

export function intArg(args, key, fallback) {
  const v = args[key] ?? fallback
  const n = Number(v)
  if (!Number.isInteger(n) || n < 1) throw new Error(`--${key} 须为正整数，得到 ${v}`)
  return n
}

// 与 evidence.mjs 同口径：yyyyMMdd-HHmmss（上海时间）
export function stamp(d = new Date()) {
  return d.toLocaleString('sv-SE', { timeZone: 'Asia/Shanghai' }).replace(/[-: ]/g, '').replace(/^(\d{8})(\d{6})$/, '$1-$2')
}

export function newRunDir(label) {
  return ensureDir(join(RESULTS_ROOT, `${stamp()}-${label}`))
}

// ---------- 只读数据库查询（sems_app，与 consistency-check.sql 同一账号） ----------

let appPassword
const appEnv = () => {
  appPassword ??= readDotEnv().SEMS_APP_DB_PASSWORD
  return { ...process.env, MYSQL_PWD: appPassword }
}

export async function sql(query) {
  const { stdout } = await execFileAsync(
    'docker',
    ['exec', '-e', 'MYSQL_PWD', MYSQL_CONTAINER, 'mysql', '-usems_app', 'sems', '-N', '-B', '-e', query],
    { env: appEnv(), maxBuffer: 64 * 1024 * 1024 },
  )
  return stdout.split(/\r?\n/).filter((l) => l.length > 0).map((l) => l.split('\t'))
}

export async function scalar(query) {
  const rows = await sql(query)
  return Number(rows[0]?.[0] ?? 0)
}

const int = (v) => {
  const n = Number(v)
  if (!Number.isInteger(n)) throw new Error(`非法整数：${v}`)
  return n
}
const safeCode = (v) => {
  if (!/^[A-Za-z0-9-]+$/.test(v)) throw new Error(`非法袋码：${v}`) // 袋码形如 SJB-M-2611-00048-E
  return v
}
const safeUuid = (v) => {
  if (!/^[0-9a-f-]{36}$/i.test(v)) throw new Error(`非法 UUID：${v}`)
  return v
}

export const idleCount = (stationId) =>
  scalar(`SELECT COUNT(*) FROM bag WHERE station_id=${int(stationId)} AND status='IDLE'`)

export async function idleBagCodes(stationId) {
  return (await sql(`SELECT bag_code FROM bag WHERE station_id=${int(stationId)} AND status='IDLE' ORDER BY id`)).map((r) => r[0])
}

export const holdingCount = (userId) =>
  scalar(`SELECT COUNT(*) FROM bag_order WHERE user_id=${int(userId)} AND status IN ('PENDING_USE','IN_USE','RETURNING')`)

export const stationOrderCount = (stationId) =>
  scalar(`SELECT COUNT(*) FROM bag_order WHERE borrow_station_id=${int(stationId)}`)

export const orderCountByRequestId = (uuid) =>
  scalar(`SELECT COUNT(*) FROM bag_order WHERE client_request_id='${safeUuid(uuid)}'`)

export async function bagStatus(bagCode) {
  const rows = await sql(`SELECT status FROM bag WHERE bag_code='${safeCode(bagCode)}'`)
  return rows[0]?.[0] ?? null
}

// ---------- Redis 库存键（与 StockGate.KEY 同名；经 captcha.mjs 的 redisCli，口令不进命令行） ----------

export const stockKey = (stationId) => `sems:stock:${int(stationId)}`

export async function redisGetNum(key) {
  const v = await redisCli(['GET', key])
  return v === '' ? null : Number(v)
}

// 预热或强制设定库存键，TTL 与 C-12（24 h）一致
export async function redisSetStock(stationId, value) {
  await redisCli(['SET', stockKey(stationId), String(int(value)), 'EX', '86400'])
}

// ---------- 一致性巡检（scripts/consistency-check.sql，只读，口径 @max_holding 由调用方给出） ----------

function execWithStdin(cmd, args, input, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { env, windowsHide: true })
    let out = ''
    let err = ''
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', (d) => { out += d })
    child.stderr.on('data', (d) => { err += d })
    child.on('error', reject)
    child.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error(`${cmd} 退出码 ${code}：${err.slice(0, 300)}`))))
    child.stdin.end(input)
  })
}

export async function consistencyCheck(maxHolding = 3) {
  const text = readFileSync(join(ROOT, 'scripts', 'consistency-check.sql'), 'utf8')
  const stdout = await execWithStdin(
    'docker',
    ['exec', '-i', '-e', 'MYSQL_PWD', MYSQL_CONTAINER, 'mysql', '-usems_app', 'sems', `--init-command=SET @max_holding=${int(maxHolding)}`],
    text,
    appEnv(),
  )
  const hits = stdout.split(/\r?\n/).filter((l) => /^INV-\d+\t/.test(l))
  return { violations: hits.length, sample: hits.slice(0, 5) }
}

// ---------- 造数（只经 API；数据库仅用于核对） ----------

export async function adminToken() {
  const a = getAccount('perf-admin')
  return (await loginOrThrow(a.phone, a.password)).token
}

export async function createStation(platformToken, tag) {
  const code = `PF${Date.now().toString(36).toUpperCase()}${Math.floor(Math.random() * 100)}`.slice(0, 20)
  const data = await call('POST', '/stations', {
    token: platformToken,
    body: { stationCode: code, name: `perf-${tag}-${code}`.slice(0, 50), address: `性能测试站点 ${tag}`, openHours: '全天', warnThreshold: 0 },
  })
  return data.id
}

// 站管账号：平台建档 → 首次登录 → 改密（SDS 9.2，否则 1006）→ 以新口令取令牌；口令不落盘
export async function createStationAdmin(platformToken, stationId, tag) {
  const phone = randomPhone('134')
  const created = await call('POST', '/users', {
    token: platformToken,
    body: { phone, nickname: `perf-${tag}`.slice(0, 20), role: 'STATION_ADMIN', stationId },
  })
  const first = await loginOrThrow(phone, created.initialPassword)
  const newPassword = randomPassword()
  await call('PUT', '/users/me/password', { token: first.token, body: { oldPassword: created.initialPassword, newPassword } })
  return (await loginOrThrow(phone, newPassword)).token
}

export async function createBags(platformToken, stationId, count) {
  const data = await call('POST', '/bags/batch', { token: platformToken, body: { stationId, spec: 'M', count } })
  return data.bagCodes
}

export async function stockIn(stationAdminToken, bagCodes) {
  for (let i = 0; i < bagCodes.length; i += 100) {
    await call('POST', '/bags/stock-in', { token: stationAdminToken, body: { bagCodes: bagCodes.slice(i, i + 100) } })
  }
}

async function registerAndLogin(pool) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const phone = randomPhone('134')
    const password = randomPassword()
    const r = await register(phone, password, `perf-${pool}`)
    if (r.code === 3003) continue // 手机号已存在，换一个
    if (r.code !== 0) throw new Error(`注册失败 pool=${pool} code=${r.code} ${r.message}`)
    const s = await loginOrThrow(phone, password)
    return { phone, token: s.token, userId: String(s.user.id), pool }
  }
  throw new Error(`注册重试耗尽 pool=${pool}`)
}

// 并发 concurrency 路注册 + 登录（每次登录经 Redis 读验证码）
export async function makeUsers(pool, count, concurrency = 20) {
  const out = new Array(count)
  let next = 0
  const worker = async () => {
    while (next < count) {
      const i = next
      next += 1
      out[i] = await registerAndLogin(pool)
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, count) }, worker))
  return out
}

// ---------- CSV / JSON ----------

const csvEsc = (v) => {
  const s = v === undefined || v === null ? '' : String(v)
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
}

export function writeCsv(file, columns, rows) {
  ensureDir(dirname(file))
  const lines = [columns.join(','), ...rows.map((r) => columns.map((c) => csvEsc(r[c])).join(','))]
  writeFileSync(file, `${lines.join('\n')}\n`, 'utf8')
}

// 数据文件只含本脚本生成的简单字段（无逗号、无引号），按行切分即可
export function readCsv(file) {
  if (!existsSync(file)) throw new Error(`缺少 ${file}，请先运行 tests/perf/prepare.mjs`)
  const [head, ...lines] = readFileSync(file, 'utf8').split(/\r?\n/).filter((l) => l.length > 0)
  const cols = head.split(',')
  return lines.map((l) => Object.fromEntries(l.split(',').map((v, i) => [cols[i], v])))
}

export function writeJson(file, data) {
  ensureDir(dirname(file))
  writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`, 'utf8')
}

export function readContext() {
  const file = join(DATA_DIR, 'context.json')
  if (!existsSync(file)) throw new Error('缺少 tests/.local/perf/context.json，请先运行 tests/perf/prepare.mjs')
  return JSON.parse(readFileSync(file, 'utf8'))
}

export const bagsFor = (station) => readCsv(join(DATA_DIR, 'bags.csv')).filter((r) => r.station === station).map((r) => r.bagCode)
export const usersFor = (pool) => readCsv(join(DATA_DIR, 'users.csv')).filter((r) => r.pool === pool)

// ---------- 断言与统计 ----------

// items: {name, pass, detail?}；advisory 项只记录、不影响总判定（用于"待主会话裁决"的口径差异）
export function checker() {
  const items = []
  return {
    items,
    check(name, pass, detail) {
      items.push({ name, pass: Boolean(pass), ...(detail === undefined ? {} : { detail }) })
      return Boolean(pass)
    },
    advisory(name, pass, detail) {
      items.push({ name, pass: Boolean(pass), advisory: true, ...(detail === undefined ? {} : { detail }) })
      return Boolean(pass)
    },
    get passed() {
      return items.every((i) => i.pass || i.advisory)
    },
  }
}

export function countBy(items, keyFn) {
  const out = {}
  for (const it of items) {
    const k = keyFn(it)
    out[k] = (out[k] ?? 0) + 1
  }
  return out
}

// 最近秩法（nearest-rank）：idx = ceil(p/100·n) − 1
export function percentile(sortedAsc, p) {
  if (sortedAsc.length === 0) return null
  const idx = Math.min(sortedAsc.length - 1, Math.max(0, Math.ceil((p / 100) * sortedAsc.length) - 1))
  return sortedAsc[idx]
}

export function latencyStats(ms) {
  const s = [...ms].sort((a, b) => a - b)
  return {
    n: s.length,
    min: s[0] ?? null,
    p50: percentile(s, 50),
    p90: percentile(s, 90),
    p95: percentile(s, 95),
    p99: percentile(s, 99),
    max: s.at(-1) ?? null,
  }
}

// 发令枪：所有任务先挂起，统一放行，尽量同一时刻发出
export function burst(fns) {
  let go
  const gate = new Promise((r) => {
    go = r
  })
  const jobs = fns.map(async (fn) => {
    await gate
    return fn()
  })
  go()
  return Promise.all(jobs)
}
