// ST 线共享上下文：夹具（站点、站管、用户、袋、订单、调拨）、限流节奏（C-14）、响应采集（ST-09 扫描用，仅内存）。
// 只使用 tests/api/lib，不修改 lib。被测实例由 run-security.mjs 的环境变量决定（默认 8082 · Redis 库 1）。
import { randomBytes, randomUUID } from 'node:crypto'
import { networkInterfaces } from 'node:os'
import { sleep } from '../../lib/env.mjs'
import { request, newCaptcha, randomPassword, randomPhone } from '../../lib/client.mjs'
import { getAccount } from '../../lib/accounts.mjs'

export const RUN = randomBytes(3).toString('hex') // 本次运行后缀：站点名/站点码/昵称带 sec- 前缀，便于识别
export const PHONE_PREFIX = '135' // sec 线手机号前缀（api=136，perf=134，ngx=133）
export const observed = [] // {method, path, status, text}：ST-09 扫描用，只在内存，不落盘

// ---------- 袋码（SDS 7.4 / 基线 10.1，校验位模 31）----------
export const ALPHABET31 = '0123456789ABCDEFGHJKLMNPQRTUVWX'
const cv = (c) => (/\d/.test(c) ? Number(c) : c.charCodeAt(0) - 55)
export function bagCode(spec, yymm, serial) {
  const seq = String(serial).padStart(5, '0')
  const body = `${spec}${yymm}${seq}`
  let sum = 0
  for (let i = 0; i < body.length; i += 1) sum += (i + 1) * cv(body[i])
  return `SJB-${spec}-${yymm}-${seq}-${ALPHABET31[sum % 31]}`
}
// 格式与校验位都合法、但库中不存在的袋码（yyMM=9912 不会由真实建档产生）
export const nonexistentBag = (n = 1) => bagCode('S', '9912', 90000 + n)

// ---------- HTTP 采集 ----------
// observed 记录的 path 为完整路径（/api/v1/...），供 ST-09 按列表端点正则筛选
export async function rq(method, path, opts = {}) {
  const r = await request(method, path, opts)
  const full = opts.root ? path : `/api/v1${path}`
  observed.push({ method, path: full, status: r.status, text: JSON.stringify(r.body ?? null) })
  return r
}

// ---------- 限流节奏：C-14 登录 10 次/IP/分、验证码 20 次/IP/分（固定窗口）。滑动窗口内控制在上限以下 ----------
const LIMIT = { captcha: 18, login: 9 }
const hits = { captcha: [], login: [] }
export function markHit(kind) { hits[kind].push(Date.now()) }
export async function pace(kind) {
  const q = hits[kind]
  for (;;) {
    const now = Date.now()
    while (q.length && now - q[0] >= 60_000) q.shift()
    if (q.length < LIMIT[kind]) break
    await sleep(q[0] + 60_000 - now + 300)
  }
  markHit(kind)
}
// 等待到上一次登录/验证码请求之后已满 ms（用于突发用例前开启新的固定窗口）
export async function quietFor(ms) {
  for (;;) {
    const last = Math.max(0, ...hits.login, ...hits.captcha)
    const wait = last + ms - Date.now()
    if (wait <= 0) return
    await sleep(wait)
  }
}

export async function captchaPaced() {
  await pace('captcha')
  return newCaptcha()
}

// 登录（节奏化）；captcha 可复用（验证码重放用例）
export async function loginRaw(phone, password, captcha) {
  await pace('login')
  const c = captcha ?? (await captchaPaced())
  return rq('POST', '/auth/login', { body: { phone, password, captchaId: c.captchaId, captchaCode: c.captchaCode } })
}

// 登录成功返回 {token, user}；失败抛错（不打印手机号与口令）
// 5001（窗口内超限）时等待一个窗口后重试：夹具登录不应因同库其他会话的节奏而失败（突发用例另行控制）
export async function tokenFor(phone, password) {
  for (let attempt = 0; ; attempt += 1) {
    const r = await loginRaw(phone, password)
    if (r.code === 0) return { token: r.data.token, user: r.data.user }
    if (r.code === 5001 && attempt < 3) { await sleep(65_000); continue }
    throw new Error(`登录失败 code=${r.code}`)
  }
}

// ---------- 时间（审计查询 beginTime，按东八区本地时间）----------
export function localDateTime(d = new Date()) {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
  }).format(d).replace(' ', 'T')
}

// ---------- 夹具 ----------
export async function platformLogin() {
  const a = getAccount('sec-admin')
  const s = await tokenFor(a.phone, a.password)
  return { token: s.token, id: s.user.id, user: s.user }
}

export async function createStation(token, label) {
  const r = await rq('POST', '/stations', {
    token,
    body: { stationCode: `SEC${RUN}${label}`.toUpperCase(), name: `sec-${RUN}-${label}`, address: 'SEC 测试地址', openHours: '08:00-22:00', warnThreshold: 2 },
  })
  if (r.code !== 0) throw new Error(`建站失败 ${label} code=${r.code}`)
  return { id: r.data.id, label }
}

// 站管：平台建档 → 初始口令首登改密 → 重新登录（旧令牌因 token_version+1 失效）
export async function createStaff(platToken, stationId, label) {
  const phone = randomPhone(PHONE_PREFIX)
  const r = await rq('POST', '/users', { token: platToken, body: { phone, nickname: `sec-${label}`, role: 'STATION_ADMIN', stationId } })
  if (r.code !== 0) throw new Error(`建站管失败 ${label} code=${r.code}`)
  const initial = r.data.initialPassword
  const first = await tokenFor(phone, initial)
  const pwd = randomPassword()
  const ch = await rq('PUT', '/users/me/password', { token: first.token, body: { oldPassword: initial, newPassword: pwd } })
  if (ch.code !== 0) throw new Error(`站管改密失败 ${label} code=${ch.code}`)
  const s = await tokenFor(phone, pwd)
  return { label, id: r.data.id, phone, password: pwd, token: s.token, stationId }
}

// 用户：经 API 注册（不带口令明文输出）
export async function registerUser(label) {
  const phone = randomPhone(PHONE_PREFIX)
  const password = randomPassword()
  const c = await captchaPaced()
  const r = await rq('POST', '/auth/register', { body: { phone, password, nickname: `sec-${label}`, captchaId: c.captchaId, captchaCode: c.captchaCode } })
  if (r.code !== 0) throw new Error(`注册失败 ${label} code=${r.code}`)
  const s = await tokenFor(phone, password)
  return { label, id: s.user.id, phone, password, token: s.token }
}

// 平台建袋（C-08 上限内）→ 取袋码（按批次查询）
export async function makeBags(platToken, stationId, count, spec = 'M') {
  const r = await rq('POST', '/bags/batch', { token: platToken, body: { stationId, spec, count } })
  if (r.code !== 0) throw new Error(`建档失败 code=${r.code}`)
  const batchNo = r.data.batchNo
  const l = await rq('GET', '/bags', { token: platToken, query: { stationId, batchNo, pageNum: 1, pageSize: 100 } })
  if (l.code !== 0) throw new Error(`查批次失败 code=${l.code}`)
  return { batchNo, codes: l.data.records.map((x) => x.bagCode) }
}

// 审计查询（分页取全，按 beginTime 限定本次运行）
export async function auditRows({ token, userId, result, beginTime, pages = 10 }) {
  const out = []
  for (let p = 1; p <= pages; p += 1) {
    const r = await rq('GET', '/audit-logs', { token, query: { pageNum: p, pageSize: 100, userId, result, beginTime } })
    if (r.code !== 0) throw new Error(`审计查询失败 code=${r.code}`)
    out.push(...r.data.records)
    if (p * 100 >= r.data.total) break
  }
  return out
}

// 等待审计异步写入（队列 + 调用方线程兜底，通常 < 1s）
export async function waitAudit(fn, expected, timeoutMs = 10_000) {
  const t0 = Date.now()
  let last
  for (;;) {
    last = await fn()
    if (last.length >= expected || Date.now() - t0 > timeoutMs) return last
    await sleep(500)
  }
}

export function lanIPv4() {
  for (const list of Object.values(networkInterfaces())) {
    for (const a of list ?? []) if (a.family === 'IPv4' && !a.internal) return a.address
  }
  return null
}

// 一次性建立共享夹具：平台管理员、站 A/B/C、站 A/B 站管、用户 A/B/M，站 A/B 建袋，站 A 入库，用户 A 取袋一单，B→C 调拨单
export async function buildWorld() {
  const startedAt = localDateTime(new Date(Date.now() - 2000)) // 审计时间窗起点：必须在第一笔写操作之前取
  const plat = await platformLogin()
  const stA = await createStation(plat.token, 'A')
  const stB = await createStation(plat.token, 'B')
  const stC = await createStation(plat.token, 'C')
  const staffA = await createStaff(plat.token, stA.id, 'stA')
  const staffB = await createStaff(plat.token, stB.id, 'stB')
  const userA = await registerUser('userA')
  const userB = await registerUser('userB')
  const userM = await registerUser('userM')
  const bagsA = await makeBags(plat.token, stA.id, 3)
  const bagsB = await makeBags(plat.token, stB.id, 3) // [0] 报修/追溯用、[1] 调拨用、[2] 报修（IDLE）用
  const si = await rq('POST', '/bags/stock-in', { token: staffA.token, body: { bagCodes: bagsA.codes } })
  if (si.code !== 0) throw new Error(`站 A 入库失败 code=${si.code}`)
  const ord = await rq('POST', '/orders', { token: userA.token, body: { bagCode: bagsA.codes[0], orderType: 'PICKUP', clientRequestId: randomUUID() } })
  if (ord.code !== 0) throw new Error(`用户 A 取袋失败 code=${ord.code}`)
  // 调拨单号为「SELECT MAX + 1」生成，他线并发建单时可能 DuplicateKey → 3003（观察到的竞争，见 README）；夹具重试
  let alloc
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    alloc = await rq('POST', '/allocations', { token: plat.token, body: { fromStationId: stB.id, toStationId: stC.id, plannedCount: 1, remark: 'sec-fixture' } })
    if (alloc.code !== 3003) break
  }
  if (alloc.code !== 0) throw new Error(`建调拨单失败 code=${alloc.code}`)
  return {
    plat, stA, stB, stC, staffA, staffB, userA, userB, userM, bagsA, bagsB,
    orderNoA: ord.data.orderNo, allocId: alloc.data.id,
    startedAt,
  }
}
