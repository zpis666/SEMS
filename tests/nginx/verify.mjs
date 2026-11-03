// T4 Nginx 部署配置与上线检查（任务书 T4；SDS 11.4、11.7、9.7、12.7 ST-07/ST-08；基线 C-22、C-23、第 10 章）
//
// 用法（仓库根目录，PowerShell 7）：
//   node tests\nginx\verify.mjs                 一条命令：生成自签证书 → 起拓扑 → 逐项检查 → 闭环冒烟 → 写证据 → 收拾
//   node tests\nginx\verify.mjs --keep-up       检查后保留拓扑（调试用）
//   node tests\nginx\verify.mjs --skip-smoke    跳过 Playwright 冒烟（调试用）
//
// 前置：deploy/docker/.env 已存在（db-up）；MySQL（sems-v1-mysql，3316）与 Redis（sems-v1-redis，6389）已运行；
//       backend/target-run/sems-backend-1.0.0.jar 与 frontend/dist 已构建。
// 只操作 compose 项目 sems-v1-ngx（容器 sems-v1-ngx-nginx、sems-v1-ngx-backend）；不触碰 sems-v1-mysql/redis 与旧版 sems-* 容器。
// 证据：tests/evidence/nginx/<yyyyMMdd-HHmmss>/（gitignore）。所有写出的文本经 redact()：口令、JWT、手机号明文不落盘。
// 后端 prod 实例使用 Redis 库 3（SPRING_DATA_REDIS_DATABASE=3）；本脚本的验证码读取同样使用 SEMS_REDIS_DB=3。

import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import http from 'node:http'
import https from 'node:https'
import net from 'node:net'
import tls from 'node:tls'
import { X509Certificate } from 'node:crypto'
import { EVIDENCE_ROOT, ROOT, readDotEnv, sleep } from '../api/lib/env.mjs'
import { login } from '../api/lib/client.mjs'
import { loadAccounts } from '../api/lib/accounts.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const CERT_DIR = join(HERE, '.certs')
const CA = join(CERT_DIR, 'fullchain.pem')
const KEEP_UP = process.argv.includes('--keep-up')
const SKIP_SMOKE = process.argv.includes('--skip-smoke')

// ---- 自我启动：NODE_EXTRA_CA_CERTS 须在进程启动前设定，子进程才信任自签证书（不关闭证书校验）----
if (process.env.SEMS_NGX_CHILD !== '1') {
  mkdirSync(CERT_DIR, { recursive: true })
  if (!existsSync(CA)) {
    const gen = spawnSync('openssl', [
      'req', '-x509', '-newkey', 'rsa:2048', '-sha256', '-days', '30', '-nodes',
      '-keyout', join(CERT_DIR, 'privkey.pem'), '-out', CA, '-subj', '/CN=example.edu',
      '-addext', 'subjectAltName=DNS:example.edu,DNS:localhost,IP:127.0.0.1',
      '-addext', 'basicConstraints=critical,CA:TRUE',
      '-addext', 'keyUsage=critical,digitalSignature,keyEncipherment,keyCertSign',
      '-addext', 'extendedKeyUsage=serverAuth',
    ], { encoding: 'utf8' })
    if (gen.status !== 0) throw new Error('生成自签证书失败（openssl）')
  }
  const child = spawnSync(process.execPath, [fileURLToPath(import.meta.url), ...process.argv.slice(2)], {
    stdio: 'inherit',
    env: {
      ...process.env,
      SEMS_NGX_CHILD: '1',
      NODE_EXTRA_CA_CERTS: CA,
      SEMS_BASE_URL: 'https://localhost:18443',
      SEMS_REDIS_DB: '3',
    },
  })
  process.exit(child.status ?? 1)
}

// ---- 常量 -------------------------------------------------------------------
const PROJECT = 'sems-v1-ngx'
const COMPOSE = ['compose', '-p', PROJECT, '-f', join(HERE, 'docker-compose.yml'), '--env-file', join(ROOT, 'deploy', 'docker', '.env')]
const NGX = 'sems-v1-ngx-nginx'
const BE = 'sems-v1-ngx-backend'
const BASE = 'https://localhost:18443'
const HTTP_BASE = 'http://localhost:18080'
const WS_URL = 'wss://localhost:18443/ws'
const SHOT_DIR = join(ROOT, '文档', '测试附件', '2026-11-03', 'nginx', 'screenshots')
const STAMP = new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Shanghai' }).replace(/[-: ]/g, '').replace(/^(\d{8})(\d{6})$/, '$1-$2')
const EVI = join(EVIDENCE_ROOT, 'nginx', STAMP)
mkdirSync(join(EVI, 'headers'), { recursive: true })
mkdirSync(join(EVI, 'logs'), { recursive: true })

const SECURITY = {
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'content-security-policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' wss:; media-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
}

// ---- 脱敏与记录 --------------------------------------------------------------
let secretList = null
function secrets() {
  if (secretList) return secretList
  const env = readDotEnv()
  const list = ['MYSQL_ROOT_PASSWORD', 'SEMS_APP_DB_PASSWORD', 'SEMS_OPS_DB_PASSWORD', 'REDIS_PASSWORD', 'SEMS_JWT_SECRET']
    .map((k) => env[k])
    .filter(Boolean)
  for (const a of Object.values(loadAccounts())) if (a?.password) list.push(a.password)
  secretList = [...new Set(list)].sort((a, b) => b.length - a.length)
  return secretList
}

export function redact(text) {
  let t = String(text ?? '')
  for (const s of secrets()) t = t.split(s).join('***')
  t = t.replace(/eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*/g, 'eyJ***')
  t = t.replace(/Bearer\s+[A-Za-z0-9._-]{8,}/g, 'Bearer ***')
  t = t.replace(/(?<!\d)1[3-9]\d{9}(?!\d)/g, '1**********')
  return t
}

const commands = []
function run(cmd, args, { input, env, label } = {}) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', input, env: env ?? process.env, maxBuffer: 256 * 1024 * 1024, windowsHide: true })
  const stdout = redact(r.stdout ?? '')
  const stderr = redact(r.stderr ?? '')
  commands.push({ label: label ?? [cmd, ...args].join(' '), exit: r.status, summary: `${stdout}${stderr}`.trim().slice(0, 400) })
  return { exit: r.status, stdout, stderr, out: `${stdout}${stderr}` }
}

function write(name, content) {
  const file = join(EVI, name)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, redact(typeof content === 'string' ? content : JSON.stringify(content, null, 2)), 'utf8')
  return name
}

const checks = []
async function check(id, title, expected, fn) {
  const started = Date.now()
  try {
    const r = await fn()
    checks.push({ id, title, expected, actual: redact(r.actual), pass: !!r.pass, note: r.note ? redact(r.note) : undefined, evidence: r.evidence ?? [], ms: Date.now() - started })
  } catch (e) {
    checks.push({ id, title, expected, actual: `异常：${redact(e.message)}`, pass: false, evidence: [], ms: Date.now() - started })
  }
  const last = checks[checks.length - 1]
  console.log(`${last.pass ? 'PASS' : 'FAIL'} ${id} ${title} | ${last.actual}`)
}

// ---- HTTP 原始请求（保留重复头，便于检查"无重复"）-----------------------------
function rawRequest(method, url, { headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(url)
    const lib = u.protocol === 'https:' ? https : http
    const req = lib.request({ method, hostname: u.hostname, port: u.port, path: `${u.pathname}${u.search}`, headers, timeout: 30_000 }, (res) => {
      const chunks = []
      res.on('data', (c) => chunks.push(c))
      res.on('end', () => resolve({ status: res.statusCode, rawHeaders: res.rawHeaders, body: Buffer.concat(chunks).toString('utf8') }))
    })
    req.on('timeout', () => req.destroy(new Error('请求超时')))
    req.on('error', reject)
    if (body !== undefined) req.write(body)
    req.end()
  })
}

// rawHeaders 为 [name, value, name, value, …]，同名头保留多次出现
function allHeaderValues(raw, name) {
  const out = []
  for (let i = 0; i < raw.length; i += 2) if (raw[i].toLowerCase() === name) out.push(raw[i + 1])
  return out
}

function securityProblems(res) {
  const problems = []
  for (const [name, value] of Object.entries(SECURITY)) {
    const vals = allHeaderValues(res.rawHeaders, name)
    if (vals.length !== 1) problems.push(`${name} 出现 ${vals.length} 次`)
    else if (vals[0] !== value) problems.push(`${name} 值不符：${vals[0]}`)
  }
  return problems
}

// ---- 数据库只读查询（root，口令经 MYSQL_PWD 环境变量传入，不进命令行）--------
function mysqlRoot(sql) {
  const env = readDotEnv()
  const r = spawnSync('docker', ['exec', '-e', 'MYSQL_PWD', 'sems-v1-mysql', 'mysql', '-uroot', '-N', '-B', 'sems', '-e', sql], {
    encoding: 'utf8',
    env: { ...process.env, MYSQL_PWD: env.MYSQL_ROOT_PASSWORD },
    windowsHide: true,
  })
  if (r.status !== 0) throw new Error(`root 只读查询失败（exit ${r.status}）`)
  return r.stdout
}

function tcpProbe(host, port, timeout = 3000) {
  return new Promise((resolve) => {
    const s = net.connect({ host, port })
    const timer = setTimeout(() => {
      s.destroy()
      resolve('超时')
    }, timeout)
    s.on('connect', () => {
      clearTimeout(timer)
      s.destroy()
      resolve('已连通')
    })
    s.on('error', (e) => {
      clearTimeout(timer)
      resolve(e.code)
    })
  })
}

function hostListeners(ports) {
  const r = run('netstat', ['-ano', '-p', 'TCP'], { label: 'netstat -ano -p TCP（宿主监听）' })
  const rows = []
  for (const line of r.stdout.split(/\r?\n/)) {
    const m = /^\s*TCP\s+(\S+):(\d+)\s+\S+\s+LISTENING\s+(\d+)/.exec(line)
    if (!m || !ports.includes(Number(m[2]))) continue
    const t = run('tasklist', ['/FI', `PID eq ${m[3]}`, '/FO', 'CSV', '/NH'], { label: `tasklist PID ${m[3]}` })
    const name = /^"([^"]+)"/.exec(t.stdout.trim())?.[1] ?? '未知'
    rows.push({ address: m[1], port: Number(m[2]), pid: Number(m[3]), process: name })
  }
  return rows
}

// ---- 闭环冒烟（Playwright）--------------------------------------------------
function runSmoke() {
  const pwCli = join(ROOT, 'frontend', 'node_modules', 'playwright', 'cli.js')
  const env = {
    ...process.env,
    SEMS_NGX_PW_OUT: join(EVI, 'playwright-output'),
    SEMS_NGX_PW_JSON: join(EVI, 'smoke', 'playwright-results.json'),
    SEMS_NGX_STEPS: join(EVI, 'smoke'),
    SEMS_NGX_BASE_URL: BASE,
  }
  mkdirSync(join(EVI, 'smoke'), { recursive: true })
  const r = run(process.execPath, [pwCli, 'test', '-c', join(HERE, 'playwright.config.mjs')], { env, label: 'playwright test -c tests/nginx/playwright.config.mjs（desktop + mobile）' })
  write('smoke/playwright-console.txt', r.out)
  return r.exit
}

// ---- 主流程 -----------------------------------------------------------------
async function main() {
  const started = new Date().toISOString()
  const beforeStates = containerStates()

  // 0. 前置
  await check('PRE-01', '前置：Docker 与中间件就绪、构建产物存在', '均满足', async () => {
    const info = run('docker', ['info', '--format', '{{.ServerVersion}}'], { label: 'docker info' })
    const mysql = run('docker', ['inspect', '-f', '{{.State.Health.Status}}', 'sems-v1-mysql'], { label: 'inspect sems-v1-mysql' }).stdout.trim()
    const redis = run('docker', ['inspect', '-f', '{{.State.Health.Status}}', 'sems-v1-redis'], { label: 'inspect sems-v1-redis' }).stdout.trim()
    const jar = existsSync(join(ROOT, 'backend', 'target-run', 'sems-backend-1.0.0.jar'))
    const dist = existsSync(join(ROOT, 'frontend', 'dist', 'index.html'))
    const envFile = existsSync(join(ROOT, 'deploy', 'docker', '.env'))
    const pass = info.exit === 0 && mysql === 'healthy' && redis === 'healthy' && jar && dist && envFile
    return { pass, actual: `docker ${info.stdout.trim()}；mysql=${mysql}；redis=${redis}；jar=${jar}；dist=${dist}；.env=${envFile}`, evidence: [] }
  })

  // 1. 语法检查（配置即将挂载的文件）
  const mountsFor = (confPath) => [
    '--mount', `type=bind,source=${confPath},target=/etc/nginx/conf.d/default.conf,readonly`,
    '--mount', `type=bind,source=${join(ROOT, 'deploy', 'nginx', 'snippets')},target=/etc/nginx/snippets,readonly`,
    '--mount', `type=bind,source=${CERT_DIR},target=/etc/nginx/cert,readonly`,
  ]
  await check('CFG-01', 'nginx -t 语法检查（deploy/nginx 配置，容器内 nginx:stable-alpine）', 'syntax is ok 且 test is successful', async () => {
    const r = run('docker', ['run', '--rm', ...mountsFor(join(ROOT, 'deploy', 'nginx', 'nginx.conf.example')), 'nginx:stable-alpine', 'nginx', '-t'], { label: 'docker run --rm ... nginx:stable-alpine nginx -t' })
    write('nginx-t.txt', `${r.out}`)
    const ver = run('docker', ['run', '--rm', 'nginx:stable-alpine', 'nginx', '-v'], { label: 'docker run --rm nginx:stable-alpine nginx -v' })
    write('nginx-version.txt', ver.out)
    const pass = r.exit === 0 && /syntax is ok/.test(r.out) && /test is successful/.test(r.out)
    return { pass, actual: `exit=${r.exit}；${(ver.out.match(/nginx\/[\d.]+/) ?? ['?'])[0]}`, evidence: ['nginx-t.txt'] }
  })

  await check('CFG-02', 'SDS 11.4 字面写法的实测差异（listen 443 ssl http2 的弃用告警）', '记录差异（告警出现即为证据）', async () => {
    const sdsLiteral = [
      'map $request_method $borrow_limit_key { POST $binary_remote_addr; default ""; }',
      'limit_req_zone $binary_remote_addr zone=login:10m  rate=10r/m;',
      'limit_req_zone $borrow_limit_key   zone=borrow:10m rate=30r/m;',
      'limit_req_status 429;',
      'server {',
      '  listen 443 ssl http2;',
      '  server_name example.edu;',
      '  ssl_certificate /etc/nginx/cert/fullchain.pem;',
      '  ssl_certificate_key /etc/nginx/cert/privkey.pem;',
      '  server_tokens off;',
      '  location / { return 200 "ok"; }',
      '}',
    ].join('\n')
    const file = write('sds-11.4-literal/default.conf', sdsLiteral)
    const r = run('docker', ['run', '--rm', ...mountsFor(join(EVI, file)), 'nginx:stable-alpine', 'nginx', '-t'], { label: 'nginx -t（SDS 11.4 字面写法）' })
    write('sds-11.4-literal/nginx-t.txt', r.out)
    const warned = /deprecated/i.test(r.out)
    return { pass: warned, actual: warned ? '出现 deprecated 告警（listen … http2）' : '未出现告警', note: `exit=${r.exit}`, evidence: ['sds-11.4-literal/nginx-t.txt'] }
  })

  // 2. 拉起拓扑（先清理本项目旧容器，保证每次复跑从干净状态开始）
  await check('OPS-00', '拓扑启动（docker compose up，只含 sems-v1-ngx 项目）', 'compose 退出码 0，两容器运行', async () => {
    run('docker', [...COMPOSE, 'down', '-v', '--remove-orphans'], { label: 'docker compose down -v（仅 sems-v1-ngx）' })
    const up = run('docker', [...COMPOSE, 'up', '-d'], { label: 'docker compose -p sems-v1-ngx up -d' })
    let health = null
    for (let i = 0; i < 60; i += 1) {
      await sleep(2000)
      try {
        const r = await rawRequest('GET', `${BASE}/api/health`)
        health = r
        if (r.status === 200 && r.body.trim() === '{"status":"UP"}') break
      } catch {
        health = null
      }
    }
    const ps = run('docker', ['ps', '--filter', `label=com.docker.compose.project=${PROJECT}`, '--format', '{{.Names}} {{.Status}}'], { label: 'docker ps（sems-v1-ngx）' })
    write('compose-ps.txt', ps.out)
    const pass = up.exit === 0 && health?.status === 200 && /sems-v1-ngx-backend/.test(ps.out) && /sems-v1-ngx-nginx/.test(ps.out)
    return { pass, actual: `compose exit=${up.exit}；健康检查 ${health?.status ?? '无响应'}`, evidence: ['compose-ps.txt'] }
  })

  // 3. 上线检查：OPS
  await check('OPS-01', '健康检查 https://localhost:18443/api/health', '200 且 {"status":"UP"}', async () => {
    const r = await rawRequest('GET', `${BASE}/api/health`)
    write('headers/api-health.json', { status: r.status, rawHeaders: r.rawHeaders, body: r.body })
    const pass = r.status === 200 && r.body.trim() === '{"status":"UP"}'
    return { pass, actual: `HTTP ${r.status} ${r.body.trim()}`, evidence: ['headers/api-health.json'] }
  })

  await check('OPS-02', '端口暴露：只发布 18080、18443；后端无端口映射；宿主其他 8080 监听属于 dev 实例', '仅 127.0.0.1:18080、127.0.0.1:18443', async () => {
    const port = run('docker', ['port', NGX], { label: `docker port ${NGX}` })
    write('docker-port.txt', port.out)
    const bePorts = run('docker', ['inspect', '-f', '{{json .HostConfig.PortBindings}}', BE], { label: `docker inspect ${BE} PortBindings` }).stdout.trim()
    const pub8080 = run('docker', ['ps', '--format', '{{.Names}} {{.Ports}}'], { label: 'docker ps（检查是否有容器发布 8080）' }).stdout
      .split(/\r?\n/).filter((l) => /:8080->/.test(l))
    const listeners = hostListeners([8080, 8082, 8083, 18080, 18443])
    write('host-listeners.json', listeners)
    const expectedPorts = ['80/tcp -> 127.0.0.1:18080', '443/tcp -> 127.0.0.1:18443']
    const got = port.stdout.split(/\r?\n/).map((s) => s.trim()).filter(Boolean)
    const pass = expectedPorts.every((e) => got.some((g) => g.includes(e))) && got.length === 2 && (bePorts === '{}' || bePorts === 'null') && pub8080.length === 0
    const owner8080 = listeners.filter((l) => l.port === 8080).map((l) => `${l.address}:${l.port}=${l.process}`).join(',')
    return { pass, actual: `nginx 发布 ${got.join(' | ')}；后端 PortBindings=${bePorts}；发布 8080 的容器=${pub8080.length}；宿主 8080 监听=${owner8080 || '无'}`, evidence: ['docker-port.txt', 'host-listeners.json'] }
  })

  await check('OPS-03', '容器内后端只监听回环（prod：server.address=127.0.0.1）', '8080 仅见回环地址，无 0.0.0.0 / :: 通配', async () => {
    const r = run('docker', ['exec', NGX, 'netstat', '-tln'], { label: `docker exec ${NGX} netstat -tln` })
    write('netstat-nginx-container.txt', r.out)
    const lines = r.stdout.split(/\r?\n/).filter((l) => /:8080\s/.test(l) && /LISTEN/.test(l))
    const loopbackOnly = lines.length > 0 && lines.every((l) => /(127\.0\.0\.1|::ffff:127\.0\.0\.1):8080/.test(l)) && !lines.some((l) => /(0\.0\.0\.0|:::|\[::\]):8080/.test(l))
    const beLog = run('docker', ['logs', BE], { label: `docker logs ${BE}` })
    const profileProd = /profile is active: "prod"/.test(beLog.out)
    write('logs/backend.log', beLog.out)
    return { pass: loopbackOnly && profileProd, actual: `8080 监听：${lines.map((l) => l.trim().split(/\s+/)[3]).join(',') || '无'}；prod profile=${profileProd}`, evidence: ['netstat-nginx-container.txt', 'logs/backend.log'] }
  })

  await check('OPS-04', '绕过网关：宿主侧经容器 IP 访问 8080 无 HTTP 响应（对照：同地址 80 同样无响应；经 127.0.0.1:18443 正常）', '容器IP:8080 无响应；127.0.0.1:18443 返回 200', async () => {
    const ip = run('docker', ['inspect', '-f', '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}', NGX], { label: `docker inspect ${NGX} 容器 IP` }).stdout.trim()
    if (!ip) return { pass: false, actual: '无法取得容器 IP' }
    const httpProbeOf = async (url) => {
      try {
        const r = await fetch(url, { signal: AbortSignal.timeout(5000) })
        return `HTTP ${r.status}`
      } catch {
        return '无 HTTP 响应（超时/断开）'
      }
    }
    const h8080 = await httpProbeOf(`http://${ip}:8080/api/health`)
    const h80 = await httpProbeOf(`http://${ip}:80/`)
    const hPositive = await httpProbeOf(`${BASE}/api/health`)
    const tcp8080 = await tcpProbe(ip, 8080)
    const tcp9999 = await tcpProbe(ip, 9999)
    write('gateway-bypass.json', { containerIp: ip, http_container8080: h8080, http_container80_control: h80, http_127_18443_positive: hPositive, tcp_container8080: tcp8080, tcp_container9999_control: tcp9999 })
    const pass = h8080.startsWith('无 HTTP') && hPositive === 'HTTP 200'
    return {
      pass,
      actual: `容器IP:8080=${h8080}；对照 容器IP:80=${h80}；127.0.0.1:18443=${hPositive}`,
      note: `Docker Desktop(Windows) 下宿主对容器 bridge IP 的 TCP 握手对任意端口都成功（对照 9999=${tcp9999}），TCP 结果不具判别力，故以 HTTP 层为准；宿主 127.0.0.1:8080 属 dev 实例，不是本拓扑。`,
      evidence: ['gateway-bypass.json', 'docker-port.txt', 'netstat-nginx-container.txt'],
    }
  })

  // 4. 安全头与路由（SEC、SPA、DOC）
  const asset = readdirSync(join(ROOT, 'frontend', 'dist', 'assets')).find((f) => f.endsWith('.js'))
  const headerTargets = [
    ['root', `${BASE}/`, 200],
    ['asset', `${BASE}/assets/${asset}`, 200],
    ['api-health', `${BASE}/api/health`, 200],
    ['api-orders-mine-401', `${BASE}/api/v1/orders/mine`, 401],
    ['spa-unknown', `${BASE}/no-such-page`, 200],
    ['nginx-404', `${BASE}/assets/does-not-exist.js`, 404],
    ['docs-404', `${BASE}/v3/api-docs`, 404],
    ['redirect-301', `${HTTP_BASE}/x?y=1`, 301],
  ]
  await check('SEC-01', '安全头：五项齐全、值正确、无重复（/、/assets/、/api/*、404、401、301）', '每个响应五项各 1 次且值一致；状态码符合预期', async () => {
    const rows = []
    for (const [name, url, expectStatus] of headerTargets) {
      const r = await rawRequest('GET', url)
      write(`headers/${name}.json`, { url, status: r.status, rawHeaders: r.rawHeaders })
      const problems = securityProblems(r)
      rows.push({ name, status: r.status, expectStatus, problems })
    }
    const serverHeader = (await rawRequest('GET', `${BASE}/api/health`)).rawHeaders
    const serverVal = allHeaderValues(serverHeader, 'server')
    const versionLeak = serverVal.some((v) => /nginx\/\d/.test(v))
    const bad = rows.filter((x) => x.status !== x.expectStatus || x.problems.length)
    write('security-headers-summary.json', rows)
    return { pass: bad.length === 0 && !versionLeak, actual: `${rows.length - bad.length}/${rows.length} 目标通过；Server=${serverVal.join(',')}`, note: bad.length ? bad.map((b) => `${b.name}:${b.status}:${b.problems.join(';')}`).join(' | ') : undefined, evidence: ['security-headers-summary.json', 'headers/'] }
  })

  await check('SEC-02', '缓存：/assets/* 长缓存且仅一条 Cache-Control；/index.html 不长缓存', 'assets=public, max-age=2592000, immutable；/=no-cache', async () => {
    const a = await rawRequest('GET', `${BASE}/assets/${asset}`)
    const i = await rawRequest('GET', `${BASE}/`)
    const aVals = allHeaderValues(a.rawHeaders, 'cache-control')
    const iVals = allHeaderValues(i.rawHeaders, 'cache-control')
    const pass = aVals.length === 1 && aVals[0] === 'public, max-age=2592000, immutable' && iVals.length === 1 && !/max-age=\d{6,}/.test(iVals[0])
    return { pass, actual: `assets=${aVals.join(' | ')}；index=${iVals.join(' | ')}`, evidence: ['headers/asset.json', 'headers/root.json'] }
  })

  await check('SEC-03', '80 → 443 的 301 跳转（保留路径与查询串）', 'Location: https://localhost/x?y=1（$host 不含端口）', async () => {
    const r = await rawRequest('GET', `${HTTP_BASE}/x?y=1`)
    const loc = allHeaderValues(r.rawHeaders, 'location')[0]
    const pass = r.status === 301 && loc === 'https://localhost/x?y=1'
    return { pass, actual: `HTTP ${r.status} Location=${loc}`, note: '本机映射为 18443；Location 不带端口是 return 301 https://$host$request_uri 的既定行为。', evidence: ['headers/redirect-301.json'] }
  })

  await check('SEC-04', 'TLS：1.2 与 1.3 握手成功且证书校验通过（SAN 正确）；1.1 被拒绝', 'TLS1.2/1.3 授权通过；TLS1.1 握手失败', async () => {
    const hs = (min, max) => new Promise((resolve) => {
      const s = tls.connect({ host: '127.0.0.1', port: 18443, servername: 'localhost', ca: readFileSync(CA), minVersion: min, maxVersion: max, ciphers: 'DEFAULT:@SECLEVEL=0' }, () => {
        const cert = s.getPeerCertificate()
        const out = { min, protocol: s.getProtocol(), authorized: s.authorized, san: cert.subjectaltname }
        s.end()
        resolve(out)
      })
      s.on('error', (e) => resolve({ min, error: e.code || e.message }))
    })
    const t11 = await hs('TLSv1.1', 'TLSv1.1')
    const t12 = await hs('TLSv1.2', 'TLSv1.2')
    const t13 = await hs('TLSv1.3', 'TLSv1.3')
    const san = new X509Certificate(readFileSync(join(CERT_DIR, 'fullchain.pem'))).subjectAltName
    write('tls.json', { tls11: t11, tls12: t12, tls13: t13, certSAN: san })
    const sanOk = /DNS:example\.edu/.test(san) && /DNS:localhost/.test(san)
    const pass = t12.authorized === true && t12.protocol === 'TLSv1.2' && t13.authorized === true && t13.protocol === 'TLSv1.3' && !!t11.error && sanOk
    return { pass, actual: `TLS1.2=${t12.protocol}/${t12.authorized}；TLS1.3=${t13.protocol}/${t13.authorized}；TLS1.1=${t11.error ?? t11.protocol}；SAN=${san}`, evidence: ['tls.json'] }
  })

  await check('SEC-05', '请求体上限：2 MB POST → 413，且带五项安全头', '413 且五项齐全', async () => {
    const body = Buffer.alloc(2 * 1024 * 1024, 0x61)
    const r = await rawRequest('POST', `${BASE}/api/health`, { headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(body.length) }, body })
    write('headers/413.json', { status: r.status, rawHeaders: r.rawHeaders })
    const problems = securityProblems(r)
    const pass = r.status === 413 && problems.length === 0
    return { pass, actual: `HTTP ${r.status}；安全头问题=${problems.length ? problems.join(';') : '无'}`, evidence: ['headers/413.json'] }
  })

  await check('SPA-01', 'SPA 回退：前端路由返回 index.html（200）', '/m/bag/{袋码} 与 /station/workbench 均 200 且含 #app', async () => {
    const a = await rawRequest('GET', `${BASE}/m/bag/SJB-M-2611-00001-X`)
    const b = await rawRequest('GET', `${BASE}/station/workbench`)
    const pass = a.status === 200 && b.status === 200 && a.body.includes('id="app"') && b.body.includes('id="app"')
    return { pass, actual: `/m/bag/… ${a.status}；/station/workbench ${b.status}`, evidence: [] }
  })

  await check('DOC-01', '接口文档关闭：经 Nginx 与容器内直连 /v3/api-docs、/swagger-ui.html 均 404', '全部 404', async () => {
    const paths = ['/v3/api-docs', '/swagger-ui.html', '/swagger-ui/index.html']
    const viaNginx = []
    for (const p of paths) viaNginx.push(`${p}=${(await rawRequest('GET', `${BASE}${p}`)).status}`)
    const direct = []
    for (const p of paths) {
      const r = run('docker', ['exec', NGX, 'wget', '-S', '-q', '-O', '/dev/null', `http://127.0.0.1:8080${p}`], { label: `docker exec ${NGX} wget -S http://127.0.0.1:8080${p}` })
      const m = /HTTP\/1\.[01] (\d{3})/.exec(r.stdout + r.stderr)
      direct.push(`${p}=${m ? m[1] : '无状态'}`)
    }
    const pass = viaNginx.every((x) => x.endsWith('=404')) && direct.every((x) => x.endsWith('=404'))
    return { pass, actual: `经 Nginx：${viaNginx.join(' ')}；容器内直连：${direct.join(' ')}`, evidence: [] }
  })

  await check('IP-01', '伪造 X-Forwarded-For / X-Real-IP：审计 IP 为真实对端（Docker 网关），非伪造值', '审计 ip = 网关地址', async () => {
    const gw = run('docker', ['network', 'inspect', `${PROJECT}_default`, '-f', '{{range .IPAM.Config}}{{.Gateway}}{{end}}'], { label: 'docker network inspect 网关' }).stdout.trim()
    const forged = ['203.0.113.77', '198.51.100.66']
    const probes = []
    for (let i = 0; i < 2; i += 1) {
      const r = await rawRequest('GET', `${BASE}/api/v1/orders/mine`, {
        headers: { Authorization: `Bearer forged.${Date.now()}.${i}`, 'X-Forwarded-For': forged[0], 'X-Real-IP': forged[1] },
      })
      probes.push(r.status)
      await sleep(300)
    }
    const rows = mysqlRoot("SELECT ip, error_code, result, request_uri FROM audit_log WHERE request_uri='/api/v1/orders/mine' AND result='DENIED' ORDER BY id DESC LIMIT 2")
    write('audit-rows.txt', rows)
    const ips = rows.trim().split(/\r?\n/).map((l) => l.split('\t')[0])
    const pass = probes.every((s) => s === 401) && ips.length === 2 && ips.every((ip) => ip === gw) && !ips.some((ip) => forged.includes(ip))
    return { pass, actual: `探测状态 ${probes.join(',')}；审计 ip=${ips.join(',')}；网关=${gw}`, note: '审计 ip 取自 audit_log 的 ip 字段（root 只读查询）。', evidence: ['audit-rows.txt'] }
  })

  // 5. 限流（C-22）。先登录取得 WebSocket 用令牌（之后不再登录，避免占用登录桶）
  let token = null
  await check('AUTH-00', '获取平台管理员令牌（ngx-admin，供 WebSocket 与冒烟使用）', '登录成功', async () => {
    const acc = loadAccounts()['ngx-admin']
    const r = await login(acc.phone, acc.password)
    token = r.code === 0 ? r.data.token : null
    return { pass: !!token, actual: token ? '令牌已获取（不记录）' : `登录失败 ${r.code}` }
  })

  // WS-01/02 不需要登录：先做
  await check('WS-01', 'WebSocket 无首帧：约 10 秒后以 4401 关闭', '关闭码 4401，耗时约 10 秒', async () => {
    const t0 = Date.now()
    const ws = new WebSocket(WS_URL)
    const res = await new Promise((resolve) => {
      ws.onclose = (e) => resolve({ code: e.code, ms: Date.now() - t0 })
      setTimeout(() => resolve({ code: 'timeout', ms: Date.now() - t0 }), 30_000)
    })
    return { pass: res.code === 4401 && res.ms >= 7000 && res.ms <= 15_000, actual: `关闭码 ${res.code}，耗时 ${Math.round(res.ms / 1000)} 秒` }
  })

  await check('WS-02', 'WebSocket 错误令牌：立即以 4401 关闭', '关闭码 4401', async () => {
    const t0 = Date.now()
    const ws = new WebSocket(WS_URL)
    const res = await new Promise((resolve) => {
      ws.onopen = () => ws.send(JSON.stringify({ type: 'AUTH', token: 'invalid.token.value' }))
      ws.onclose = (e) => resolve({ code: e.code, ms: Date.now() - t0 })
      setTimeout(() => resolve({ code: 'timeout', ms: Date.now() - t0 }), 30_000)
    })
    return { pass: res.code === 4401, actual: `关闭码 ${res.code}，耗时 ${res.ms} 毫秒` }
  })

  let idleResult = null
  let idlePromise = Promise.resolve()
  await check('WS-03', 'WebSocket 正确令牌：AUTH_OK，PING→PONG', '收到 AUTH_OK 与 PONG', async () => {
    const ws = new WebSocket(WS_URL)
    const seen = []
    const res = await new Promise((resolve) => {
      ws.onopen = () => ws.send(JSON.stringify({ type: 'AUTH', token }))
      ws.onmessage = (ev) => {
        const msg = JSON.parse(String(ev.data))
        seen.push(msg.type)
        if (msg.type === 'AUTH_OK') ws.send(JSON.stringify({ type: 'PING' }))
        if (msg.type === 'PONG') resolve({ ok: true, seen })
      }
      ws.onclose = (e) => resolve({ ok: false, code: e.code, seen })
      setTimeout(() => resolve({ ok: false, seen, note: 'timeout' }), 15_000)
    })
    // WS-04：收到 PONG 后不再发送任何帧，观察 Nginx 的 proxy_read_timeout 120 秒
    if (res.ok) {
      const tIdle = Date.now()
      idlePromise = new Promise((resolve) => {
        ws.onclose = (e) => resolve({ code: e.code, idleSec: Math.round((Date.now() - tIdle) / 1000) })
        setTimeout(() => resolve({ code: 'still-open', idleSec: Math.round((Date.now() - tIdle) / 1000) }), 200_000)
      }).then((r) => {
        idleResult = r
      })
    } else {
      try { ws.close() } catch { /* 已关闭 */ }
    }
    return { pass: res.ok, actual: `消息序列 ${seen.join(' → ')}${res.ok ? '' : `；关闭码 ${res.code ?? res.note ?? '未知'}`}` }
  })

  // 6. 限流检查：先等待令牌桶回满，再依次做取袋与登录（登录桶最后做，之后等待）
  await sleep(65_000)
  await check('LIM-02', '取袋限流：POST /api/v1/orders 连发 41 次出现 429；GET /api/v1/orders/mine 同期不受影响', 'POST 至少 11 次通过且出现 429；GET 无 429', async () => {
    const posts = []
    const gets = []
    for (let i = 0; i < 41; i += 1) {
      const p = await rawRequest('POST', `${BASE}/api/v1/orders`, { headers: { 'Content-Type': 'application/json', 'X-Real-IP': `198.51.100.${i % 200}` }, body: '{}' })
      posts.push(p)
      const g = await rawRequest('GET', `${BASE}/api/v1/orders/mine`)
      gets.push(g.status)
    }
    const codes = posts.map((p) => p.status)
    const passed = codes.filter((s) => s !== 429).length
    const limited = codes.filter((s) => s === 429).length
    const limited429NoCode = posts.filter((p) => p.status === 429 && !/"code"/.test(p.body)).length
    const getLimited = gets.filter((s) => s === 429).length
    write('orders-flood.json', { post: codes, get: gets, post429NoCode: limited429NoCode })
    const pass = passed >= 11 && limited >= 1 && limited429NoCode === limited && getLimited === 0
    return { pass, actual: `POST 通过 ${passed}、429 ${limited}（其中无业务码 ${limited429NoCode}）；GET 429=${getLimited}`, evidence: ['orders-flood.json'] }
  })

  await sleep(65_000)
  await check('LIM-01', '登录限流：一分钟内 20 次登录，前 6 次进入后端，之后 429（无业务码 JSON）；伪造头不改变计数', '前 5 次非 429；后续出现 ≥ 10 次 429 且无 code', async () => {
    const statuses = []
    const bodies = []
    for (let i = 0; i < 20; i += 1) {
      const r = await rawRequest('POST', `${BASE}/api/v1/auth/login`, {
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': `203.0.113.${i + 1}`, 'X-Real-IP': `198.51.100.${i + 1}` },
        body: JSON.stringify({ phone: '13300000000', password: 'T4-probe-0000', captchaId: 'none', captchaCode: 'xxxx' }),
      })
      statuses.push(r.status)
      bodies.push(r.body)
    }
    const firstFive = statuses.slice(0, 5).every((s) => s !== 429)
    const limited = statuses.filter((s) => s === 429).length
    const limitedNoCode = statuses.map((s, i) => (s === 429 && !/"code"/.test(bodies[i]) ? 1 : 0)).reduce((a, b) => a + b, 0)
    write('login-flood.json', { statuses, sampleBody429: bodies.find((_, i) => statuses[i] === 429) ?? null })
    const pass = firstFive && limited >= 10 && limitedNoCode === limited
    return { pass, actual: `状态序列 ${statuses.join(',')}；429=${limited}，其中无 code=${limitedNoCode}`, note: '未认证的假账号（假验证码）不计入口令失败锁定（C-10）。', evidence: ['login-flood.json'] }
  })

  // 7. 日志与证据（冒烟之前先做 Nginx 日志扫描，冒烟之后再做一次）
  await sleep(65_000)
  let smokeExit = null
  if (!SKIP_SMOKE) {
    await check('SMK-01', '闭环冒烟（Playwright，经 Nginx）：取件主链与寄件主链，desktop 1440×900 与 mobile 390×844', 'playwright 退出码 0；每个视口全部步骤通过；截图落盘', async () => {
      smokeExit = runSmoke()
      const res = JSON.parse(readFileSync(join(EVI, 'smoke', 'playwright-results.json'), 'utf8'))
      const must = ['user-login', 'pickup-borrow', 'pickup-start', 'pickup-return', 'pickup-recycle', 'send-borrow', 'send-start', 'send-direct-drop-recycle', 'scan-page-load', 'dashboard', 'bag-qrcode-preview']
      const perProject = ['desktop', 'mobile'].map((p) => {
        const file = join(EVI, 'smoke', `steps-${p}.json`)
        const steps = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : []
        const missing = must.filter((m) => !steps.some((s) => s.step === m))
        return { project: p, count: steps.length, missing }
      })
      const shots = existsSync(SHOT_DIR) ? readdirSync(SHOT_DIR).filter((f) => f.endsWith('.png')).length : 0
      const stepsOk = perProject.every((p) => p.count > 0 && p.missing.length === 0)
      const pass = smokeExit === 0 && res.stats.unexpected === 0 && res.stats.expected >= 2 && stepsOk && shots >= 20
      const detail = perProject.map((p) => `${p.project}:${p.count}步${p.missing.length ? `（缺 ${p.missing.join(',')}）` : ''}`).join('，')
      return { pass, actual: `退出码 ${smokeExit}；通过 ${res.stats.expected}、失败 ${res.stats.unexpected}；${detail}；截图 ${shots} 张`, evidence: ['smoke/playwright-results.json', 'smoke/steps-desktop.json', 'smoke/steps-mobile.json'] }
    })
  } else {
    checks.push({ id: 'SMK-01', title: '闭环冒烟', expected: '—', actual: '未执行（--skip-smoke）', pass: false, evidence: [] })
  }

  await idlePromise
  await check('WS-04', 'WebSocket 空闲：收到 PONG 后不再发送，服务端按 C-19×2（60 秒）无 PING 以 1001 关闭', '约 60 秒后以 1001 关闭（应用层心跳超时先于 Nginx 的 120 秒读超时生效）', async () => {
    const r = idleResult ?? { code: 'unknown', idleSec: null }
    const pass = r.code === 1001 && typeof r.idleSec === 'number' && r.idleSec >= 55 && r.idleSec <= 70
    return { pass, actual: `关闭码 ${r.code}，空闲 ${r.idleSec} 秒后关闭`, note: `SemsWebSocketHandler：连续两个心跳周期无 PING 即 GOING_AWAY(1001)（backend/src/main/java/com/sems/push/SemsWebSocketHandler.java）。Nginx proxy_read_timeout 120s 未成为首个生效的超时。` }
  })

  await check('LOG-01', 'Nginx 日志：不含令牌、Authorization 头、口令值；访问日志不含查询串', '口令值与令牌命中 0；访问日志行无 ?', async () => {
    const logs = run('docker', ['logs', NGX], { label: `docker logs ${NGX}` })
    write('logs/nginx.log', logs.out)
    const text = logs.out
    const env = readDotEnv()
    const valueHits = ['SEMS_JWT_SECRET', 'SEMS_APP_DB_PASSWORD', 'REDIS_PASSWORD', 'MYSQL_ROOT_PASSWORD'].filter((k) => env[k] && text.includes(env[k])).length
      + Object.values(loadAccounts()).filter((a) => a?.password && text.includes(a.password)).length
    const bearer = (text.match(/Bearer\s+\S/gi) ?? []).length
    const authorization = (text.match(/Authorization/gi) ?? []).length
    const accessLines = text.split(/\r?\n/).filter((l) => /\] "(GET|POST|PUT|DELETE|HEAD|OPTIONS) /.test(l))
    const accessWithQuery = accessLines.filter((l) => /"[A-Z]+ [^"]*\?/.test(l)).length
    const pass = valueHits === 0 && bearer === 0 && authorization === 0 && accessWithQuery === 0 && accessLines.length > 0
    return { pass, actual: `访问日志 ${accessLines.length} 行，含查询串 ${accessWithQuery} 行；口令值命中 ${valueHits}，Bearer ${bearer}，Authorization ${authorization}`, note: '路径中含 password 字样（如 /api/v1/users/me/password）属正常，不计为泄漏；error.log 按 nginx 规则记录请求行（含查询串），本次未在查询串中传递口令。', evidence: ['logs/nginx.log'] }
  })

  await check('LOG-02', '后端日志：不含 JWT 密钥、数据库或 Redis 口令，不含令牌', '扫描命中 0', async () => {
    const beLog = run('docker', ['logs', BE], { label: `docker logs ${BE}（冒烟后）` })
    write('logs/backend.log', beLog.out)
    const env = readDotEnv()
    const leaks = ['SEMS_JWT_SECRET', 'SEMS_APP_DB_PASSWORD', 'REDIS_PASSWORD', 'MYSQL_ROOT_PASSWORD'].filter((k) => env[k] && beLog.out.includes(env[k]))
    const bearer = (beLog.out.match(/Bearer\s+ey/gi) ?? []).length
    return { pass: leaks.length === 0 && bearer === 0, actual: `密钥/口令命中 ${leaks.length}；Bearer 令牌命中 ${bearer}（扫描只计数，不输出内容）`, evidence: ['logs/backend.log'] }
  })

  // 8. 收拾与礼让核对
  const afterStates = containerStates()
  await check('GUARD-01', '礼让：未改动 sems-v1-mysql/redis 与旧版 sems-mysql/redis 的运行状态', '四个容器状态与开始时一致', async () => {
    const same = JSON.stringify(beforeStates.filter((s) => s.name.startsWith('sems-') && !s.name.startsWith('sems-v1-ngx'))) === JSON.stringify(afterStates.filter((s) => s.name.startsWith('sems-') && !s.name.startsWith('sems-v1-ngx')))
    return { pass: same, actual: afterStates.filter((s) => !s.name.startsWith('sems-v1-ngx')).map((s) => `${s.name}:${s.state}`).join('，') }
  })

  const selfAudit = scanEvidence()
  await check('EVI-01', '证据自查：证据目录中无令牌、口令、手机号明文', '命中 0', async () => ({ pass: selfAudit.hits === 0, actual: `扫描 ${selfAudit.files} 个文件，命中 ${selfAudit.hits}` }))

  if (!KEEP_UP) {
    run('docker', [...COMPOSE, 'down', '-v'], { label: 'docker compose -p sems-v1-ngx down -v（收拾）' })
    const left = run('docker', ['ps', '-a', '--filter', `label=com.docker.compose.project=${PROJECT}`, '--format', '{{.Names}}'], { label: 'docker ps -a（sems-v1-ngx）' }).stdout.trim()
    checks.push({ id: 'CLEAN-01', title: '收拾：compose down -v 后 sems-v1-ngx 无残留容器', expected: '无残留', actual: left ? `残留：${left}` : '无残留', pass: left === '', evidence: [] })
  }

  // 9. 汇总
  const passed = checks.filter((c) => c.pass).length
  const summary = {
    stamp: STAMP,
    started,
    finished: new Date().toISOString(),
    node: process.version,
    docker: run('docker', ['version', '--format', '{{.Server.Version}}'], { label: 'docker version' }).stdout.trim(),
    nginxImage: (run('docker', ['run', '--rm', 'nginx:stable-alpine', 'nginx', '-v'], { label: 'nginx -v（镜像）' }).out.match(/nginx\/[\d.]+/) ?? ['?'])[0],
    total: checks.length,
    passed,
    failed: checks.length - passed,
    skippedSmoke: SKIP_SMOKE,
    keepUp: KEEP_UP,
  }
  write('checks.json', checks)
  write('commands.json', commands)
  write('summary.json', summary)
  console.log(`\n证据目录：${EVI}`)
  console.log(`结果：${passed}/${checks.length} 通过`)
  process.exitCode = passed === checks.length ? 0 : 1
}

function containerStates() {
  const r = run('docker', ['ps', '-a', '--format', '{{.Names}}\t{{.State}}'], { label: 'docker ps -a（状态快照）' })
  return r.stdout.split(/\r?\n/).filter(Boolean).map((l) => {
    const [name, state] = l.split('\t')
    return { name, state }
  })
}

// 自查：扫描证据目录（不含 Playwright 的 HTML 报告以外的所有文本）
function scanEvidence() {
  const env = readDotEnv()
  const forbidden = ['SEMS_JWT_SECRET', 'SEMS_APP_DB_PASSWORD', 'REDIS_PASSWORD', 'MYSQL_ROOT_PASSWORD'].map((k) => env[k]).filter(Boolean)
  for (const a of Object.values(loadAccounts())) if (a?.password) forbidden.push(a.password)
  let files = 0
  let hits = 0
  const walk = (dir) => {
    for (const name of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, name.name)
      if (name.isDirectory()) walk(p)
      else if (/\.(json|txt|log|md)$/i.test(name.name)) {
        files += 1
        const text = readFileSync(p, 'utf8')
        for (const f of forbidden) if (text.includes(f)) hits += 1
        hits += (text.match(/eyJ[A-Za-z0-9_-]{8,}\./g) ?? []).length
        hits += (text.match(/(?<!\d)1[3-9]\d{9}(?!\d)/g) ?? []).length
      }
    }
  }
  walk(EVI)
  return { files, hits }
}

main().catch((e) => {
  console.error(redact(e.stack ?? e.message))
  process.exitCode = 1
  // 异常时也收拾，避免残留拓扑占用端口
  if (!KEEP_UP) run('docker', [...COMPOSE, 'down', '-v'], { label: 'docker compose down -v（异常收拾）' })
})
