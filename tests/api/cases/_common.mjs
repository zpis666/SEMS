// 用例公共工具（下划线开头，不被 run.mjs 当作模块加载）。
// - 限流节流：8080 实例的 C-14 是每 IP 每分钟（验证码 20、登录 10）、每用户每分钟（取袋 20），
//   这里按滚动 60 秒窗口把本进程的请求数压在上限以下，保证任一固定窗口内不触发 5001。
// - 证据脱敏：记录前把手机号（明文）替换为掩码；令牌、口令、验证码由 lib/evidence.mjs 按键名打码。
import { randomInt, randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { request, randomPhone, randomPassword } from '../lib/client.mjs'
import { captchaAnswer } from '../lib/captcha.mjs'
import { LOCAL_DIR, sleep } from '../lib/env.mjs'

export const ALPHABET31 = '0123456789ABCDEFGHJKLMNPQRTUVWX'
export const BAG_RE = /^SJB-[SML]-\d{4}-\d{5}-[0-9A-HJ-NP-RT-X]$/
export const BATCH_RE = /^BB\d{12}$/
export const ORDER_RE = /^OD\d{14}[0-9A-Za-z]{4}$/

// ---------- 节流 ----------
// 状态落盘（tests/.local/api-pacer.json，gitignore）：连续运行两次时，上一轮的请求仍占用服务端的固定窗口。
const LIMITS = { captcha: [19, 60_000], login: [9, 60_000], borrow: [19, 60_000] }
const STATE_FILE = join(LOCAL_DIR, 'api-pacer.json')
function loadHits() {
  try { return JSON.parse(readFileSync(STATE_FILE, 'utf8')) } catch { return {} }
}
const hits = loadHits()
export async function pace(bucket) {
  const [kind] = bucket.split(':')
  const [limit, span] = LIMITS[kind]
  for (;;) {
    const now = Date.now()
    const list = (hits[bucket] ?? []).filter((t) => now - t < span)
    hits[bucket] = list
    if (list.length < limit) {
      list.push(now)
      mkdirSync(LOCAL_DIR, { recursive: true })
      writeFileSync(STATE_FILE, JSON.stringify(hits))
      return
    }
    await sleep(span - (now - list[0]) + 50)
  }
}

// ---------- 证据脱敏 ----------
export function maskPhone(s) {
  return typeof s === 'string' && /^1[3-9]\d{9}$/.test(s) ? `${s.slice(0, 3)}****${s.slice(-4)}` : s
}
function scrub(v, key) {
  if (v === null || v === undefined) return v
  if (key === 'imageBase64' && typeof v === 'string') return '[base64 图片已省略]'
  // 快递运单号可关联收件人与包裹：证据中只留首尾各 2 位（断言仍用原值）
  if (key && /^trackingNo$/i.test(key) && typeof v === 'string') return v.length > 4 ? `${v.slice(0, 2)}***${v.slice(-2)}` : '***'
  if (typeof v === 'string') {
    if (key && /phone/i.test(key)) return maskPhone(v)
    return maskPhone(v).replace(/(phone=)(1[3-9]\d{9})/g, (_, a, b) => a + maskPhone(b))
  }
  if (Array.isArray(v)) return v.map((x) => scrub(x))
  if (typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, scrub(x, k)]))
  return v
}
export function clean(r) {
  return {
    status: r.status,
    code: r.code,
    message: r.message,
    ms: r.ms,
    body: scrub(r.body),
    request: r.request ? { method: r.request.method, url: scrub(r.request.url), headers: r.request.headers, body: scrub(r.request.body) } : undefined,
  }
}

// 发请求并把脱敏后的请求/响应写入当前用例证据；返回原始结果（供断言与后续步骤使用）
export async function send(ctx, method, path, opts = {}) {
  const r = await request(method, path, opts)
  ctx.record(clean(r))
  return r
}

// 全局观察（写入 summary.json 的 observed）
export const observed = { serialCollisions: [] }

// 创建类请求（调拨单号 AL、盘点单号 IC 均有 UK）：单号由各后端实例的内存计数器生成（SDS 5.3.5，单实例假设），
// 多实例共库时会与他实例重号，表现为 UK 冲突 → 3003。重号记入 observed.serialCollisions（发现 D-T1-04）；
// 本函数在 3003 时换号重试，每次尝试都保留在证据 steps 中。
export async function sendCreate(ctx, path, opts = {}) {
  let r
  for (let attempt = 1; attempt <= 8; attempt += 1) {
    r = await send(ctx, 'POST', path, opts)
    if (!(r.status === 409 && r.code === 3003)) return r
    observed.serialCollisions.push({ path, attempt, at: new Date().toISOString() })
  }
  return r
}

// ---------- 断言 ----------
export function expectApi(ctx, label, r, status, code) {
  ctx.expect(`${label}：HTTP 状态`, status, r.status)
  ctx.expect(`${label}：业务码 code`, code, r.code)
  return r
}
export const expectOk = (ctx, label, r) => expectApi(ctx, label, r, 200, 0)
export function expectErr(ctx, label, r, status, code) {
  return expectApi(ctx, label, r, status, code)
}

// ---------- 验证码 / 登录 / 注册 ----------
export async function freshCaptcha(ctx) {
  await pace('captcha')
  const r = await send(ctx, 'GET', '/auth/captcha')
  if (r.code !== 0) throw new Error(`获取验证码失败：HTTP ${r.status} code=${r.code}`)
  return { captchaId: r.data.captchaId, captchaCode: await captchaAnswer(r.data.captchaId) }
}

export async function doLogin(ctx, phone, password, { captcha, wrongCaptcha = false } = {}) {
  const c = captcha ?? (await freshCaptcha(ctx))
  await pace('login')
  return send(ctx, 'POST', '/auth/login', {
    body: { phone, password, captchaId: c.captchaId, captchaCode: wrongCaptcha ? 'ZZZZZZ' : c.captchaCode },
  })
}

export async function doRegister(ctx, { phone, password, nickname = '接口测试用户', captcha } = {}) {
  const c = captcha ?? (await freshCaptcha(ctx))
  return send(ctx, 'POST', '/auth/register', {
    body: { phone, password, nickname, captchaId: c.captchaId, captchaCode: c.captchaCode },
  })
}

// 注册 + 登录，返回 { phone, password, token, id }（建数用；失败抛错）
export async function newUser(ctx, { prefix = '136', nickname } = {}) {
  const phone = randomPhone(prefix)
  const password = randomPassword()
  const reg = await doRegister(ctx, { phone, password, nickname })
  if (reg.code !== 0) throw new Error(`注册失败：HTTP ${reg.status} code=${reg.code}`)
  const lr = await doLogin(ctx, phone, password)
  if (lr.code !== 0) throw new Error(`登录失败：HTTP ${lr.status} code=${lr.code}`)
  return { phone, password, token: lr.data.token, id: lr.data.user.id }
}

// 登录（须成功）。返回 { token, user }
export async function loginOrFail(ctx, phone, password) {
  const r = await doLogin(ctx, phone, password)
  if (r.code !== 0) throw new Error(`登录失败：HTTP ${r.status} code=${r.code}`)
  return r.data
}

// 初始口令账号：登录（mustChangePassword）→ 业务接口 1006 → 改密 → 再登录。返回 { phone, password, token, id, user }
export async function completeInitialState(ctx, phone, initialPassword, label) {
  const first = await loginOrFail(ctx, phone, initialPassword)
  const gate = await send(ctx, 'GET', '/bags', { token: first.token, query: { pageNum: 1, pageSize: 1 } })
  ctx.expect(`${label}：须先改密时业务接口返回 1006`, [403, 1006], [gate.status, gate.code])
  const next = randomPassword()
  const cp = await send(ctx, 'PUT', '/users/me/password', { token: first.token, body: { oldPassword: initialPassword, newPassword: next } })
  ctx.expect(`${label}：改密成功`, [200, 0], [cp.status, cp.code])
  const again = await loginOrFail(ctx, phone, next)
  ctx.expect(`${label}：改密后 mustChangePassword=false`, false, again.user.mustChangePassword)
  return { phone, password: next, token: again.token, id: again.user.id, user: again.user }
}

// ---------- 袋码 ----------
function valueOf(c) {
  return /[0-9]/.test(c) ? c.charCodeAt(0) - 48 : c.charCodeAt(0) - 55
}
// 码体 = 规格 + yyMM + 5 位流水（10 个字符）：SJB-L-2609-00001-5 → L260900001
export const bodyOf = (code) => {
  const p = code.split('-')
  return `${p[1]}${p[2]}${p[3]}`
}
export function weightedSum(body10) {
  let sum = 0
  for (let i = 0; i < body10.length; i++) sum += (i + 1) * valueOf(body10[i])
  return sum
}
export function checkDigitOf(body10) {
  return ALPHABET31[weightedSum(body10) % 31]
}
export function makeBagCode(spec, yymm, serial) {
  const s = String(serial).padStart(5, '0')
  return `SJB-${spec}-${yymm}-${s}-${checkDigitOf(`${spec}${yymm}${s}`)}`
}
// 北京时间的 yyMM（袋码月份段）
export function yymmNow() {
  const bj = new Date(Date.now() + 8 * 3600e3)
  return String(bj.getUTCFullYear()).slice(2) + String(bj.getUTCMonth() + 1).padStart(2, '0')
}

// ---------- 二进制 ----------
export function zipEntryCount(buf) {
  const sig = 0x06054b50 // EOCD
  for (let i = buf.length - 22; i >= 0 && i >= buf.length - 65557; i--) {
    if (buf.readUInt32LE(i) === sig) return buf.readUInt16LE(i + 10)
  }
  return -1
}
export const isPng = (buf) => buf.length > 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47
export const isZip = (buf) => buf.length > 4 && buf[0] === 0x50 && buf[1] === 0x4b

// ---------- 通用 ----------
export const uuid = () => randomUUID()
// 仅字母：避免生成的单号/运单号含 11 位数字串，与手机号形态相似（证据脱敏自查）
export function randLetters(n) {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
  let s = ''
  for (let i = 0; i < n; i++) s += A[randomInt(A.length)]
  return s
}
export function pickBody(obj, keys) {
  return Object.fromEntries(keys.filter((k) => obj[k] !== undefined).map((k) => [k, obj[k]]))
}

// 按状态取台账中的袋（平台视角）
export async function bagsOf(ctx, token, query) {
  const r = await send(ctx, 'GET', '/bags', { token, query: { pageNum: 1, pageSize: 100, ...query } })
  return r
}

// 查站点（平台视角，GET /stations 返回列表）
export async function findStation(ctx, platformToken, code) {
  const r = await send(ctx, 'GET', '/stations', { token: platformToken })
  if (r.code !== 0) throw new Error(`查询站点失败 ${r.status}/${r.code}`)
  return r.data.find((s) => s.stationCode === code)
}

// 建档 + 入库（站管），返回袋码数组（建档批次 n 只，全部入库为 IDLE）
export async function makeIdleBags(ctx, platform, admin, stationId, spec, count) {
  const b = await send(ctx, 'POST', '/bags/batch', { token: platform.token, body: { stationId, spec, count } })
  if (b.code !== 0) throw new Error(`建档失败 ${b.status}/${b.code} ${b.message}`)
  const codes = b.data.bagCodes
  const s = await send(ctx, 'POST', '/bags/stock-in', { token: admin.token, body: { bagCodes: codes } })
  if (s.code !== 0 || s.data.failed !== 0) throw new Error(`入库失败 ${s.status}/${s.code} failed=${s.data?.failed}`)
  return codes
}

export async function bagInfo(ctx, token, code) {
  return send(ctx, 'GET', `/bags/${code}`, { token })
}
export async function bagStatus(ctx, token, code) {
  const r = await bagInfo(ctx, token, code)
  return r.data?.status
}
export async function stationInv(ctx, token, stationId) {
  const r = await send(ctx, 'GET', `/stations/${stationId}/inventory`, { token })
  return r.data
}
export async function traceOf(ctx, token, code) {
  const r = await send(ctx, 'GET', `/bags/${code}/trace`, { token })
  return r.data ?? []
}
export async function orderOf(ctx, token, orderNo) {
  const r = await send(ctx, 'GET', `/orders/${orderNo}`, { token })
  return r.data
}
export async function borrowBag(ctx, user, bagCode, orderType = 'PICKUP', clientRequestId = uuid()) {
  await pace(`borrow:${user.id}`)
  return send(ctx, 'POST', '/orders', { token: user.token, body: { bagCode, orderType, clientRequestId } })
}
