// 接口层（Node 原生 fetch，直调后端 127.0.0.1:8080）：登录取令牌、造数、核对状态。
// 只用于制造前置数据与断言后端结果；页面操作一律走 UI。
// 限流（C-14）：业务码 5001 或 HTTP 429 时等待 65 秒后重试（登录 10 次/分、验证码 20 次/分，每 IP）。
import { randomUUID } from 'node:crypto'
import { captchaAnswer } from './captcha.js'
import { SEED, newPassword, randomPhone, saveSeedPassword, seedPassword, initialPassword } from './accounts.js'

export const API_BASE = 'http://127.0.0.1:8080/api/v1'

export class ApiError extends Error {
  constructor(code, message, where) {
    super(`${where} 失败（${code}）：${message || '无说明'}`)
    this.name = 'ApiError'
    this.code = code
  }
}

export const sleep = (ms) => new Promise((resolveSleep) => setTimeout(resolveSleep, ms))

export async function rateLimitWait(where) {
  console.log(`RATE_LIMITED ${where}：等待 65 秒后重试`)
  await sleep(65_000)
}

// 单次请求，不做重试；返回业务码与数据（HTTP 非 JSON 时业务码取 HTTP 状态）
export async function request(method, path, { token, body, query } = {}) {
  const url = new URL(`${API_BASE}${path}`)
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value))
  }
  const headers = { Accept: 'application/json' }
  if (token) headers.Authorization = `Bearer ${token}`
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const res = await fetch(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
  const text = await res.text()
  let json = null
  try {
    json = JSON.parse(text)
  } catch {
    json = null
  }
  const code = typeof json?.code === 'number' ? json.code : res.ok ? 0 : res.status
  return { status: res.status, code, message: json?.message ?? '', data: json?.data }
}

// 业务调用：成功返回 data；限流自动等待重试；其余失败抛 ApiError
export async function call(method, path, options = {}) {
  for (let attempt = 1; ; attempt += 1) {
    const r = await request(method, path, options)
    if (r.code === 0) return r.data
    const limited = r.code === 5001 || r.status === 429
    if (limited && attempt < 5) {
      await rateLimitWait(`${method} ${path}`)
      continue
    }
    throw new ApiError(r.code, r.message, `${method} ${path}`)
  }
}

// 验证码：GET 取 id，答案从 Redis 读取
export async function newCaptcha() {
  const captcha = await call('GET', '/auth/captcha')
  return { captchaId: captcha.captchaId, captchaCode: await captchaAnswer(captcha.captchaId) }
}

// 按手机号与口令登录（每次取新验证码）；返回 { token, user }
export async function loginByApi(phone, password) {
  for (let attempt = 1; ; attempt += 1) {
    const captcha = await newCaptcha()
    const r = await request('POST', '/auth/login', {
      body: { phone, password, captchaId: captcha.captchaId, captchaCode: captcha.captchaCode },
    })
    if (r.code === 0) return { token: r.data.token, user: r.data.user }
    if ((r.code === 5001 || r.status === 429) && attempt < 5) {
      await rateLimitWait(`POST /auth/login(${phone.slice(0, 3)}****${phone.slice(-4)})`)
      continue
    }
    throw new ApiError(r.code, r.message, `POST /auth/login(${phone.slice(0, 3)}****${phone.slice(-4)})`)
  }
}

// 种子账号会话（进程内缓存，同一次运行只登录一次）。
// 初始密码账号会被强制改密：改为随机新口令并写入本地文件，再重新登录（与 FT-08 的强制改密一致）。
const seedCache = new Map()
export function seedSession(role) {
  if (!seedCache.has(role)) seedCache.set(role, loadSeedSession(SEED[role].phone))
  return seedCache.get(role)
}

async function loadSeedSession(phone) {
  let session = await loginByApi(phone, seedPassword(phone))
  if (session.user?.mustChangePassword) {
    const next = newPassword()
    await call('PUT', '/users/me/password', {
      token: session.token,
      body: { oldPassword: initialPassword(), newPassword: next },
    })
    saveSeedPassword(phone, next)
    session = await loginByApi(phone, next)
  }
  return session
}

// 注册普通用户（口令只留在内存中，用例结束即失效）；随后取令牌
export async function freshUser(nickname = 'FT用户') {
  const phone = randomPhone('139')
  const password = newPassword()
  const captcha = await newCaptcha()
  await call('POST', '/auth/register', {
    body: { phone, password, nickname, captchaId: captcha.captchaId, captchaCode: captcha.captchaCode },
  })
  const { token, user } = await loginByApi(phone, password)
  return { phone, password, token, userId: user.id }
}

// ---- 业务数据 ----

export async function listStations(token) {
  return call('GET', '/stations', { token })
}

export async function stationByCode(token, stationCode) {
  const found = (await listStations(token)).find((station) => station.stationCode === stationCode)
  if (!found) throw new Error(`站点 ${stationCode} 不存在`)
  return found
}

// 平台建档（T00）：返回袋码清单
export async function createBags(token, stationId, count, spec = 'M') {
  const created = await call('POST', '/bags/batch', { token, body: { stationId, spec, count } })
  return created.bagCodes
}

// 站管入库（T01）
export async function stockIn(token, bagCodes) {
  return call('POST', '/bags/stock-in', { token, body: { bagCodes } })
}

export async function getBag(token, bagCode) {
  return call('GET', `/bags/${bagCode}`, { token })
}

// 用户取袋（T02）
export async function borrow(token, bagCode, orderType = 'PICKUP') {
  return call('POST', '/orders', { token, body: { bagCode, orderType, clientRequestId: randomUUID() } })
}

// 取件启用登记（T04）
export async function startPickup(token, orderNo) {
  return call('POST', `/orders/${orderNo}/start`, { token, body: { pickupCodes: 'A12,B34', parcelCount: 2 } })
}

// 申报归还（T05）
export async function declareReturn(token, orderNo, returnStationId) {
  return call('POST', `/orders/${orderNo}/return`, { token, body: { returnStationId } })
}

// 返回订单字段（OrderDetailVO.order），时间线不在此返回
export async function getOrder(token, orderNo) {
  const detail = await call('GET', `/orders/${orderNo}`, { token })
  return detail.order
}

// 站管回收（单一入口 POST /recycles，按袋状态路由 T06/T07/T08）
export async function recycle(token, bagCodes) {
  return call('POST', '/recycles', { token, body: { bagCodes } })
}

export async function createAllocation(token, fromStationId, toStationId, plannedCount) {
  return call('POST', '/allocations', { token, body: { fromStationId, toStationId, plannedCount, remark: 'FT 用例造数' } })
}

export async function dispatchAllocation(token, allocationId, bagCodes, finish = false) {
  return call('POST', `/allocations/${allocationId}/dispatch`, { token, body: { bagCodes, finish } })
}

export async function receiveAllocation(token, allocationId, bagCodes) {
  return call('POST', `/allocations/${allocationId}/receive`, { token, body: { bagCodes } })
}

// 平台创建站管账号（初始密码只在本次响应中返回一次）
export async function createStationAdmin(token, { phone, nickname, stationId }) {
  return call('POST', '/users', { token, body: { phone, nickname, role: 'STATION_ADMIN', stationId } })
}
