// 证据记录（SDS 12.5）：每个用例一个 JSON 文件
//   {timestamp, request{method,url,headers(令牌打码),body(口令打码)}, response{status,body}, assertions[{name,expected,actual,pass}]}
// 一个用例可含多次请求时，写入 steps[]，顶层 request/response 取最后一次。
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { EVIDENCE_ROOT, ensureDir } from './env.mjs'

const SECRET_KEYS = /^(password|oldPassword|newPassword|initialPassword|token|captchaCode|authorization)$/i

export function mask(value) {
  if (Array.isArray(value)) return value.map(mask)
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, SECRET_KEYS.test(k) && typeof v === 'string' ? '***' : mask(v)]))
  }
  if (typeof value === 'string' && /^Bearer\s+\S+/.test(value)) return 'Bearer ***'
  return value
}

const slug = (s) => s.replace(/[^\w一-龥-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60)
const stamp = () => new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Shanghai' }).replace(/[-: ]/g, '').replace(/^(\d{8})(\d{6})$/, '$1-$2')

export function createRecorder(suite) {
  const dir = ensureDir(join(EVIDENCE_ROOT, suite, stamp()))
  const cases = []
  const endpoints = new Set()

  // ctx.send(...) 发请求并记录；ctx.expect(name, expected, actual) 记录断言（深度比较用 JSON）
  async function runCase(id, title, fn, { endpoint } = {}) {
    const steps = []
    const assertions = []
    const ctx = {
      async send(requestFn, ...args) {
        const r = await requestFn(...args)
        steps.push(r)
        return r
      },
      record(r) { steps.push(r); return r },
      expect(name, expected, actual) {
        const pass = JSON.stringify(expected) === JSON.stringify(actual)
        assertions.push({ name, expected, actual, pass })
        return pass
      },
      expectTrue(name, actual) { return ctx.expect(name, true, Boolean(actual)) },
    }
    let error
    try { await fn(ctx) } catch (e) { error = String(e?.stack ?? e) }
    const last = steps.at(-1)
    const entry = {
      id, title, endpoint,
      timestamp: new Date().toISOString(),
      request: last ? mask({ method: last.request.method, url: last.request.url, headers: last.request.headers, body: last.request.body }) : null,
      response: last ? mask({ status: last.status, body: last.body }) : null,
      steps: steps.length > 1 ? steps.map((s) => mask({ request: s.request, response: { status: s.status, body: s.body } })) : undefined,
      assertions,
      error,
      pass: !error && assertions.length > 0 && assertions.every((a) => a.pass),
    }
    if (endpoint) (Array.isArray(endpoint) ? endpoint : [endpoint]).forEach((e) => endpoints.add(e))
    writeFileSync(join(dir, `${slug(id)}-${slug(title)}.json`), `${JSON.stringify(entry, null, 2)}\n`)
    cases.push({ id, title, endpoint, pass: entry.pass, error })
    return entry
  }

  function finish(extra = {}) {
    const summary = {
      suite, finishedAt: new Date().toISOString(), dir,
      cases: cases.length, passed: cases.filter((c) => c.pass).length, failed: cases.filter((c) => !c.pass).length,
      endpointsCovered: endpoints.size, endpoints: [...endpoints].sort(),
      failures: cases.filter((c) => !c.pass).map((c) => ({ id: c.id, title: c.title, error: c.error })),
      ...extra,
    }
    writeFileSync(join(dir, 'summary.json'), `${JSON.stringify(summary, null, 2)}\n`)
    return summary
  }

  return { dir, runCase, finish }
}
