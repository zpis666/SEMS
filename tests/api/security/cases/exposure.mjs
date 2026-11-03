// ST-08 IP 伪造（直连一半；经 Nginx 的一半由 T4 完成）与 ST-09 信息泄露。
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { request as httpRequest } from 'node:http'
import { BASE_URL, ROOT } from '../../lib/env.mjs'
import { rq, observed, lanIPv4, auditRows, waitAudit, localDateTime } from './context.mjs'

const execGit = promisify(execFile)
const PORT = new URL(BASE_URL).port || '80'
const FAKE_IP = '6.6.6.6'
const LEAK_PATTERNS = {
  javaStack: /\bat (com|org|java|jakarta|jdk)\.[\w.$]+\(/,
  javaFile: /\.java:\d+\)/,
  exceptionWord: /Exception|Caused by|Stacktrace/,
  sqlText: /SQLSTATE|SQLException|java\.sql\.|You have an error in your SQL|Unknown column|doesn't exist/i,
  classNames: /\b(com\.sems\.[\w.]+|org\.springframework|org\.mybatis|com\.baomidou)\b/,
  absolutePath: /[A-Za-z]:\\\\|\/e\/AI\/|\/home\/[a-z]|\/usr\/(local|lib)\//,
}
const PHONE_RE = /\b1[3-9]\d{9}\b/
// 列表接口（基线 6 中返回分页或列表的 GET）；本人资料（/users/me）与登录态（/auth/*）不在此列
const LIST_RE = /^\/api\/v1\/(users|bags|orders|orders\/mine|stations|stations\/warnings|audit-logs|allocations|stock-records|disinfections|inventory-checks|maintenance-records|recycles\/pending)(\?|$)/

// git grep：无命中返回空数组（退出码 1），命令与结果会进入 README
export async function gitGrep(flag, pattern, pathspecs) {
  try {
    const { stdout } = await execGit('git', ['grep', '-n', flag, '-e', pattern, '--', ...pathspecs], { cwd: ROOT, maxBuffer: 32 * 1024 * 1024 })
    return stdout.split('\n').filter(Boolean)
  } catch (e) {
    if (e.code === 1) return []
    throw e
  }
}

const leaks = (text) => Object.entries(LEAK_PATTERNS).filter(([, re]) => re.test(text)).map(([k]) => k)

export async function run(rec, w) {
  const skipped = []

  // ---------- ST-08：IP 伪造（直连） ----------
  const lan = lanIPv4()
  if (!lan) {
    skipped.push({ id: 'ST-08-01~03', reason: '本机无非回环 IPv4，无法做局域网直连伪造测试' })
  } else {
    const lanGet = async (path, token, headers = {}) => {
      const res = await fetch(`http://${lan}:${PORT}${path}`, {
        headers: { Accept: 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
        signal: AbortSignal.timeout(15_000),
      })
      const text = await res.text()
      let json = null
      try { json = JSON.parse(text) } catch { json = null }
      observed.push({ method: 'GET', path, status: res.status, text })
      return { status: res.status, code: json?.code ?? null, body: json }
    }
    const denied = async (uri, t0) => (await auditRows({ token: w.plat.token, result: 'DENIED', beginTime: t0 }))
      .filter((x) => x.requestUri?.split('?')[0] === uri && x.userId === w.userM.id)

    await rec.runCase('ST-08-01', `局域网直连 ${lan}（非 127.0.0.1）携带伪造 X-Forwarded-For/X-Real-IP：审计 IP 为真实源地址`, async (ctx) => {
      const t0 = localDateTime(new Date(Date.now() - 2000))
      const r = await lanGet('/api/v1/audit-logs', w.userM.token, { 'X-Forwarded-For': FAKE_IP, 'X-Real-IP': FAKE_IP })
      ctx.expect('USER 访问平台接口 HTTP 403 / code 2001', { status: 403, code: 2001 }, { status: r.status, code: r.code })
      const rows = await waitAudit(() => denied('/api/v1/audit-logs', t0), 1)
      ctx.expect('本次请求的 DENIED 审计恰好 1 条', 1, rows.length)
      ctx.expect('审计 IP = 真实源地址（非伪造值、非 127.0.0.1）', lan, rows[0]?.ip)
    }, { endpoint: 'GET /audit-logs' })

    await rec.runCase('ST-08-02', '127.0.0.1 直连携带 X-Real-IP（受信代理，设计上采用）：审计 IP = X-Real-IP', async (ctx) => {
      const t0 = localDateTime(new Date(Date.now() - 2000))
      const r = await ctx.send(rq, 'GET', '/audit-logs', { token: w.userM.token, headers: { 'X-Real-IP': FAKE_IP } })
      ctx.expect('HTTP 403 / code 2001', { status: 403, code: 2001 }, { status: r.status, code: r.code })
      const rows = await waitAudit(async () => (await denied('/api/v1/audit-logs', t0)).filter((x) => x.ip === FAKE_IP), 1)
      ctx.expect('受信代理下 DENIED 审计 IP = X-Real-IP，恰好 1 条', 1, rows.length)
    }, { endpoint: 'GET /audit-logs' })

    await rec.runCase('ST-08-03', '127.0.0.1 直连仅携带 X-Forwarded-For：审计 IP 不取该头（全项目禁止读 XFF）', async (ctx) => {
      const t0 = localDateTime(new Date(Date.now() - 2000))
      const r = await ctx.send(rq, 'GET', '/stats/overview', { token: w.userM.token, headers: { 'X-Forwarded-For': FAKE_IP } })
      ctx.expect('HTTP 403 / code 2001', { status: 403, code: 2001 }, { status: r.status, code: r.code })
      const rows = await waitAudit(async () => (await auditRows({ token: w.plat.token, result: 'DENIED', beginTime: t0 }))
        .filter((x) => x.requestUri?.split('?')[0] === '/api/v1/stats/overview' && x.userId === w.userM.id), 1)
      ctx.expect('恰好 1 条，且 IP = 127.0.0.1（忽略 XFF）', ['127.0.0.1'], rows.map((x) => x.ip))
    }, { endpoint: 'GET /stats/overview' })
  }

  // 静态检查（NFR-SEC-06、NFR-SEC-10）：命令与结果进入 README
  await rec.runCase('ST-08-04', '静态检查：源码无 XFF 读取调用；MyBatis 映射与注解 SQL 无 ${}（git grep）', async (ctx) => {
    const xff = await gitGrep('-i', 'x-forwarded-for', ['backend/src/main'])
    const readers = xff.filter((l) => /getHeader|getHeaders|header\(/i.test(l))
    ctx.expect('读取 XFF 的调用行数', 0, readers.length)
    const dollarMapper = await gitGrep('-F', '${', ['backend/src/main/resources/mapper'])
    ctx.expect('mapper XML 中 ${} 出现次数', 0, dollarMapper.length)
    const dollarAnno = (await gitGrep('-F', '${', ['backend/src/main/java'])).filter((l) => /@(Select|Update|Insert|Delete)/.test(l))
    ctx.expect('MyBatis 注解 SQL 中 ${} 出现次数', 0, dollarAnno.length)
    ctx.record({ request: { method: 'GIT', url: 'git grep -n -i x-forwarded-for -- backend/src/main', headers: {}, body: undefined }, status: 0, body: { hitsTotal: xff.length, lines: xff.map((l) => l.slice(0, 200)) } })
  }, { endpoint: 'static' })

  // ---------- ST-09：信息泄露 ----------
  await rec.runCase('ST-09-01', '畸形请求：非法 JSON、错误 Content-Type、超大请求体 → 4xx 且无堆栈/类名/SQL/路径', async (ctx) => {
    const a = await ctx.send(rq, 'POST', '/auth/login', { body: '{"phone": ' })
    const b = await ctx.send(rq, 'POST', '/auth/login', { body: '{"phone":"13800000000"}', headers: { 'Content-Type': 'text/plain' } })
    const c = await ctx.send(rq, 'POST', '/auth/register', { body: 'a'.repeat(6 * 1024 * 1024) })
    // ADR-08：HTTP 状态由错误码唯一决定（3001→400，5000→500）；异常只返回 5000 且不带堆栈（SDS 9.5）
    for (const [n, r] of [['非法 JSON', a], ['错误 Content-Type', b], ['超大请求体', c]]) {
      const mapped = (r.code === 3001 && r.status === 400) || (r.code === 5000 && r.status === 500)
      ctx.expectTrue(`${n}：业务码与 HTTP 状态按 ADR-08 对应（实际 ${r.status}/${r.code}）`, mapped)
      ctx.expect(`${n}：响应不含堆栈/类名/SQL/路径（命中项）`, [], leaks(JSON.stringify(r.body ?? null)))
    }
    // 修复轮次（D-SEC-04 中的 5000 误用）：错误 Content-Type 属客户端错误，必须是 400/3001，不得落入 5000/500
    ctx.expect('错误 Content-Type：HTTP 400 / code 3001（客户端错误，不得为 5000）', { status: 400, code: 3001 }, { status: b.status, code: b.code })
  }, { endpoint: 'POST /auth/login' })

  await rec.runCase('ST-09-02', '不存在路径、路径遍历、非法方法（PATCH、TRACE）→ 4xx 且无泄露', async (ctx) => {
    const nf = await ctx.send(rq, 'GET', '/nope/does-not-exist')
    ctx.expect('不存在路径 HTTP 404', 404, nf.status)
    const tr = await ctx.send(rq, 'GET', '/bags/..%2f..%2fetc%2fpasswd', { token: w.plat.token })
    ctx.expectTrue(`路径遍历 HTTP ${tr.status} 为 4xx`, tr.status >= 400 && tr.status < 500)
    const pt = await ctx.send(rq, 'PATCH', '/users/me', { token: w.userM.token, body: {} })
    ctx.expectTrue(`PATCH HTTP ${pt.status}（code ${pt.code}）为 4xx`, pt.status >= 400 && pt.status < 500)
    const trace = await new Promise((resolve) => {
      const req = httpRequest({ host: '127.0.0.1', port: PORT, method: 'TRACE', path: '/api/v1/users/me', headers: { Authorization: `Bearer ${w.userM.token}` } }, (res) => {
        let data = ''
        res.on('data', (c) => { data += c })
        res.on('end', () => resolve({ status: res.statusCode, text: data }))
      })
      req.on('error', (e) => resolve({ status: 0, text: String(e) }))
      req.end()
    })
    ctx.expectTrue(`TRACE HTTP ${trace.status} 为 405 或 404`, [405, 404].includes(trace.status))
    ctx.expect('路径遍历响应不含堆栈/类名/路径（命中项）', [], leaks(JSON.stringify(tr.body ?? null)))
    ctx.expect('PATCH 响应不含堆栈/类名/路径（命中项）', [], leaks(JSON.stringify(pt.body ?? null)))
    ctx.expect('TRACE 响应不含堆栈/类名/路径（命中项）', [], leaks(trace.text))
  }, { endpoint: ['GET /nope', 'GET /bags/{bagCode}', 'PATCH /users/me'] })

  await rec.runCase('ST-09-03', '健康检查只返回 {"status":"UP"}；无 X-Powered-By 与版本号头；actuator 为 404', async (ctx) => {
    const h = await ctx.send(rq, 'GET', '/api/health', { root: true })
    ctx.expect('body 精确等于 {"status":"UP"}', { status: 'UP' }, h.body)
    const hdr = h.headers ?? {}
    ctx.expect('无 X-Powered-By 响应头', undefined, hdr['x-powered-by'])
    ctx.expect('Server 头不含版本号', false, /\d+\.\d+/.test(hdr.server ?? ''))
    for (const p of ['/actuator/health', '/actuator/env', '/actuator/info']) {
      const r = await ctx.send(rq, 'GET', p, { root: true })
      ctx.expect(`${p} → 404`, 404, r.status)
    }
  }, { endpoint: ['GET /api/health', 'GET /actuator/*'] })

  await rec.runCase('ST-09-04', 'CORS 预检：Origin https://evil.example 不得获得 Access-Control-Allow-Origin', async (ctx) => {
    const r = await ctx.send(rq, 'OPTIONS', '/auth/login', { headers: { Origin: 'https://evil.example', 'Access-Control-Request-Method': 'POST' } })
    ctx.expect('响应无 access-control-allow-origin', undefined, r.headers?.['access-control-allow-origin'])
  }, { endpoint: 'OPTIONS /auth/login' })

  await rec.runCase('ST-09-05', '列表接口与审计列表的手机号全部掩码（扫描已采集的列表响应，排除本人资料）', async (ctx) => {
    const hits = []
    let scanned = 0
    for (const o of observed) {
      const p = o.path.replace(/\?.*$/, '')
      if (o.method !== 'GET' || !LIST_RE.test(o.path) || o.status !== 200) continue
      scanned += 1
      if (PHONE_RE.test(o.text)) hits.push({ path: p, status: o.status })
    }
    ctx.expect('扫描的列表响应数大于 0', true, scanned > 0)
    ctx.expect('列表响应中手机号明文（命中项）', [], hits.slice(0, 20))
  }, { endpoint: ['GET /users', 'GET /bags', 'GET /orders', 'GET /audit-logs', 'GET /stations', 'GET /allocations'] })

  await rec.runCase('ST-09-06', '手机号掩码（扩展）：非列表、非本人资料的响应中手机号明文（扫描全部已采集响应）', async (ctx) => {
    const hits = []
    for (const o of observed) {
      if (LIST_RE.test(o.path) || /^\/api\/v1\/(users\/me|auth\/)/.test(o.path)) continue
      if (PHONE_RE.test(o.text)) hits.push({ method: o.method, path: o.path.replace(/\?.*$/, ''), status: o.status })
    }
    ctx.expect('命中（应为空；POST /users 的建档返回值若含手机号即为偏差）', [], hits.slice(0, 20))
  }, { endpoint: 'all' })

  await rec.runCase('ST-09-07', '响应体无堆栈、类名、SQL、绝对路径（扫描全部已采集响应）', async (ctx) => {
    const hits = []
    for (const o of observed) {
      const found = leaks(o.text)
      if (found.length) hits.push({ method: o.method, path: o.path.replace(/\?.*$/, ''), status: o.status, found })
    }
    ctx.expect('命中泄露模式的响应（应为空）', [], hits.slice(0, 20))
    ctx.expect(`扫描样本数 ${observed.length}`, true, observed.length > 50)
  }, { endpoint: 'all' })

  return { skipped }
}
