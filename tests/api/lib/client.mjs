// HTTP 客户端（Node 原生 fetch）。request() 不重试、不抛错，便于断言失败分支；call() 用于造数，失败抛错。
import { randomBytes, randomInt } from 'node:crypto'
import { API_BASE, BASE_URL, sleep } from './env.mjs'
import { captchaAnswer } from './captcha.mjs'

export class ApiError extends Error {
  constructor(r, where) {
    super(`${where} 失败：HTTP ${r.status} code=${r.code} ${r.message ?? ''}`)
    this.name = 'ApiError'
    this.result = r
  }
}

// path 以 / 开头；默认拼 /api/v1，传 { root: true } 则拼到 BASE_URL（如 /api/health）。
// 返回 { status, code, message, data, body, headers, ms, raw?, request }
export async function request(method, path, { token, body, query, headers: extra, root = false, binary = false, timeoutMs = 30_000 } = {}) {
  const url = new URL((root ? BASE_URL : API_BASE) + path)
  for (const [k, v] of Object.entries(query ?? {})) {
    if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v))
  }
  const headers = { Accept: binary ? '*/*' : 'application/json', ...extra }
  if (token) headers.Authorization = `Bearer ${token}`
  let payload
  if (body !== undefined) {
    headers['Content-Type'] ??= 'application/json'
    payload = typeof body === 'string' ? body : JSON.stringify(body)
  }
  const started = performance.now()
  let res
  try {
    res = await fetch(url, { method, headers, body: payload, signal: AbortSignal.timeout(timeoutMs) })
  } catch (e) {
    return { status: 0, code: -1, message: String(e?.cause?.code ?? e?.message ?? e), ms: Math.round(performance.now() - started), request: { method, url: url.toString(), headers, body } }
  }
  const resHeaders = Object.fromEntries(res.headers.entries())
  let result
  if (binary) {
    const buf = Buffer.from(await res.arrayBuffer())
    result = { status: res.status, code: res.ok ? 0 : res.status, message: '', data: undefined, raw: buf, body: { binary: true, bytes: buf.length, contentType: resHeaders['content-type'] } }
  } else {
    const text = await res.text()
    let json = null
    try { json = JSON.parse(text) } catch { json = null }
    result = {
      status: res.status,
      code: typeof json?.code === 'number' ? json.code : res.ok ? 0 : res.status,
      message: json?.message ?? '',
      data: json?.data,
      body: json ?? text.slice(0, 2000),
    }
  }
  return { ...result, headers: resHeaders, ms: Math.round(performance.now() - started), request: { method, url: url.toString(), headers, body } }
}

// 造数用：成功返回 data；5001/429 时按 retryLimited 等待 65 秒重试，其余失败抛 ApiError
export async function call(method, path, opts = {}) {
  const { retryLimited = 0, ...rest } = opts
  for (let attempt = 0; ; attempt += 1) {
    const r = await request(method, path, rest)
    if (r.code === 0) return r.data
    if ((r.code === 5001 || r.status === 429) && attempt < retryLimited) {
      await sleep(65_000)
      continue
    }
    throw new ApiError(r, `${method} ${path}`)
  }
}

export async function newCaptcha() {
  const data = await call('GET', '/auth/captcha', { retryLimited: 3 })
  return { captchaId: data.captchaId, captchaCode: await captchaAnswer(data.captchaId) }
}

// 登录：返回 request() 的完整结果（失败不抛），r.data = { token, user }
export async function login(phone, password, captcha) {
  const c = captcha ?? (await newCaptcha())
  return request('POST', '/auth/login', { body: { phone, password, captchaId: c.captchaId, captchaCode: c.captchaCode } })
}

// 登录并要求成功；限流时等待重试
export async function loginOrThrow(phone, password) {
  for (let attempt = 0; ; attempt += 1) {
    const r = await login(phone, password)
    if (r.code === 0) return r.data
    if ((r.code === 5001 || r.status === 429) && attempt < 3) { await sleep(65_000); continue }
    throw new ApiError(r, `POST /auth/login(${phone.slice(0, 3)}****${phone.slice(-4)})`)
  }
}

export async function register(phone, password, nickname = '测试用户') {
  const c = await newCaptcha()
  return request('POST', '/auth/register', { body: { phone, password, nickname, captchaId: c.captchaId, captchaCode: c.captchaCode } })
}

// 随机手机号 ^1[3-9]\d{9}$；prefix 用于区分来源（api=136，sec=135，perf=134，ngx=133）
export function randomPhone(prefix = '136') {
  let s = prefix
  while (s.length < 11) s += String(randomInt(10))
  return s
}

// 8~32 位、含字母与数字（C-18）
export function randomPassword() {
  return `Tt${randomBytes(6).toString('hex')}7`
}
