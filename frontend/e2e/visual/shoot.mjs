// 无后端视觉验收（动效与样式改动的目检工具）。
// 每个会话先把前端构建到自己的临时目录，再用进程内的静态服务提供页面；Playwright 拦截 /api/** 与 /ws
// （数据来自 mock-api.js），在 1440×900 与 390×844 两个视口打开页面、截图，并报告：
// 空白页、控制台错误（含 Vue 运行时警告）、未被 mock 覆盖的请求、请求失败、横向溢出。
//
// 为什么不用 Vite 开发服务：它会监听源文件，多个会话同时改代码时 HMR 会互相触发页面重载，截图不可信。
// 构建快照彼此隔离，也顺带验证了代码确实能编译；改完代码调用 rebuild() 再截。
//
// 用法一（脚本）：
//   import { launch } from './e2e/visual/shoot.mjs'
//   const { shoot, close } = await launch({ role: 'PLATFORM_ADMIN' })
//   await shoot('/platform/dashboard', { name: 'dashboard' })
//   await close()
//
// 用法二（命令行）：
//   node e2e/visual/shoot.mjs --role USER --path /m/home --name home
//
// launch() 的选项：
//   role        PLATFORM_ADMIN | STATION_ADMIN | USER（决定 mock 登录态与数据范围）
//   out         截图输出目录（默认 e2e/visual/out，已 gitignore）
//   quiet       不打印逐条结果
//   build       false 时跳过构建（复用上一次会话留下的目录，仅调试用）
//
// shoot() 的选项：
//   name           输出文件名（不含视口后缀）
//   viewports      ['1440', '390'] 的子集
//   fullPage       整页截图（默认只截视口）
//   settle         截图前等待的毫秒数（默认 900，等入场动效落定）
//   waitFor        截图前等待出现的文本
//   actions        async (page, helpers) => {}：截图前的交互（打开抽屉、提交表单……）
//   reducedMotion  true 时模拟"减弱动态效果"，用于核对完成态
//   token          false 时不注入登录态（登录、注册、403、404 等公共页）
//
// 返回值：每个视口一条 { viewport, file, url, ok, blank, overflow, console, warnings, unmocked, failed }。

import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, extname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { chromium } from 'playwright'
import { createStore } from './mock-api.js'

const run = promisify(execFile)
const HERE = dirname(fileURLToPath(import.meta.url))
const FRONTEND = resolve(HERE, '..', '..')
const OUT_ROOT = join(HERE, 'out')
const VITE_BIN = join(FRONTEND, 'node_modules', 'vite', 'bin', 'vite.js')

const VIEWPORTS = {
  1440: { viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1 },
  390: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 },
}

// 与各角色对应的演示账号（手机号取 V2 种子数据；口令不参与，登录态由 token 直接注入）
const ACCOUNTS = {
  PLATFORM_ADMIN: { id: 1, stationId: null },
  STATION_ADMIN: { id: 2, stationId: 1 },
  USER: { id: 7, stationId: null },
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.zip': 'application/zip',
}

// 构建到会话私有的临时目录（不在仓库里，close() 时删除）
async function buildTo(dir, quiet) {
  if (!quiet) console.log(`[visual] 构建前端到临时目录…`)
  try {
    await run(process.execPath, [VITE_BIN, 'build', '--outDir', dir, '--emptyOutDir', '--logLevel', 'warn'], {
      cwd: FRONTEND,
      windowsHide: true,
      maxBuffer: 32 * 1024 * 1024,
    })
  } catch (err) {
    const detail = String(err.stderr || err.stdout || err.message).trim().split('\n').slice(-25).join('\n')
    throw new Error(`前端构建失败，截图无法进行：\n${detail}`)
  }
  if (!existsSync(join(dir, 'index.html'))) throw new Error('构建产物里没有 index.html')
}

// 历史模式的静态服务：带扩展名的路径按文件返回，其余一律回落到 index.html
function serveStatic(dir) {
  const root = resolve(dir)
  const server = createServer((req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405).end()
      return
    }
    let pathname
    try {
      pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
    } catch {
      res.writeHead(400).end()
      return
    }
    let file = resolve(root, `.${pathname}`)
    // 目录穿越防护：解析后的路径必须仍在产物目录内
    if (file !== root && !file.startsWith(root + sep)) {
      res.writeHead(403).end()
      return
    }
    let isFile = existsSync(file) && statSync(file).isFile()
    if (!isFile && !extname(pathname)) {
      file = join(root, 'index.html')
      isFile = true
    }
    if (!isFile) {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Not found')
      return
    }
    const body = readFileSync(file)
    res.writeHead(200, {
      'content-type': MIME[extname(file).toLowerCase()] ?? 'application/octet-stream',
      'content-length': body.length,
      'cache-control': 'no-store',
    })
    res.end(req.method === 'HEAD' ? undefined : body)
  })
  return new Promise((done, fail) => {
    server.once('error', fail)
    server.listen(0, '127.0.0.1', () => done({ server, base: `http://127.0.0.1:${server.address().port}` }))
  })
}

export async function launch({ role = 'PLATFORM_ADMIN', out = OUT_ROOT, quiet = false, build = true } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'sems-visual-'))
  let server = null
  let browser = null
  try {
    if (build) await buildTo(dir, quiet)
    const started = await serveStatic(dir)
    server = started.server
    browser = await chromium.launch()
    return createSession({ base: started.base, server, browser, role, out, quiet, dir })
  } catch (err) {
    // 启动失败也要清理：浏览器、端口与临时目录
    await browser?.close().catch(() => {})
    server?.closeAllConnections?.()
    server?.close()
    rmSync(dir, { recursive: true, force: true })
    throw err
  }
}

function createSession({ base, server, browser, role, out, quiet, dir }) {
  const store = createStore()
  const reports = []
  const sockets = new Set()

  // 服务端推送（DASHBOARD_CHANGED 等）：契约冒烟用它在不刷新页面的情况下触发看板重拉
  function broadcast(type, data = null) {
    for (const ws of sockets) {
      try {
        ws.send(JSON.stringify({ type, data }))
      } catch {
        sockets.delete(ws)
      }
    }
  }

  function loginAs(nextRole) {
    const acc = ACCOUNTS[nextRole] ?? ACCOUNTS.PLATFORM_ADMIN
    store.role.current = nextRole
    store.role.userId = acc.id
    store.role.stationId = acc.stationId ?? 1
  }
  loginAs(role)

  // 改完代码后重新构建；页面内容以新构建为准（截图前调用）
  async function rebuild() {
    await buildTo(dir, quiet)
  }

  async function openPage(path, vp, { token = true, reducedMotion = false } = {}) {
    const context = await browser.newContext({
      ...VIEWPORTS[vp],
      locale: 'zh-CN',
      timezoneId: 'Asia/Shanghai',
      reducedMotion: reducedMotion ? 'reduce' : 'no-preference',
    })
    if (token) {
      await context.addInitScript((value) => {
        try {
          sessionStorage.setItem('sems.token', value)
        } catch {
          // 存储不可用时按未登录处理
        }
      }, typeof token === 'string' ? token : `mock.${store.role.current}.${store.role.userId}`)
    }
    const page = await context.newPage()
    const problems = { console: [], warnings: [], unmocked: [], failed: [] }

    page.on('pageerror', (err) => problems.console.push(`pageerror: ${err.message}`))
    page.on('console', (msg) => {
      const text = msg.text()
      const where = msg.location()?.url ?? ''
      if (/favicon/i.test(where) || /favicon/i.test(text)) return
      if (msg.type() === 'error') problems.console.push(`console: ${text}`)
      // Vue 的运行时警告（组件未注册、prop 类型不符、渲染函数抛错）页面可能因此空白或缺块，一律当作错误
      else if (/\[Vue warn\]/.test(text)) problems.console.push(`vue: ${text.slice(0, 400)}`)
      else if (msg.type() === 'warning') problems.warnings.push(text.slice(0, 200))
    })

    // 应用自身的实时通道：应答 AUTH_OK 与心跳，状态点显示为"已连接"
    await page.routeWebSocket('**/ws', (ws) => {
      sockets.add(ws)
      ws.onMessage((raw) => {
        let msg
        try {
          msg = JSON.parse(String(raw))
        } catch {
          return
        }
        if (msg?.type === 'AUTH') ws.send(JSON.stringify({ type: 'AUTH_OK' }))
        else if (msg?.type === 'PING') ws.send(JSON.stringify({ type: 'PONG' }))
      })
    })

    // 应用自己的接口：/api/v1/** 与 /api/health
    await page.route(/^https?:\/\/[^/]+\/api\/(v1\/|health)/, async (route) => {
      const request = route.request()
      const url = new URL(request.url())
      const path = url.pathname.replace(/^\/api\/v1/, '') || '/'
      const method = request.method().toUpperCase()

      if (path === '/health') {
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: 'UP' }) })
        return
      }
      if (path === '/bags/qrcodes') {
        await route.fulfill({
          status: 200,
          contentType: 'application/zip',
          headers: { 'content-disposition': 'attachment; filename="qrcodes-mock.zip"' },
          body: Buffer.from('PK mock'),
        })
        return
      }
      if (/\/qrcode$/.test(path)) {
        await route.fulfill({ status: 200, contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64') })
        return
      }

      let body = null
      if (method !== 'GET') {
        try {
          body = request.postDataJSON()
        } catch {
          body = null
        }
      }
      // 多角色并发页面（如平台看板 + 用户页）时，以请求头里的令牌决定当前 mock 角色
      const auth = request.headers()['authorization']
      if (auth) store.setActorFromToken(auth)
      const result = store.handle(method, path, url.searchParams, body)
      if (!result) {
        problems.unmocked.push(`${method} ${path}${url.search}`)
        await route.fulfill({ status: 501, contentType: 'application/json', body: JSON.stringify({ code: 5000, message: `mock 未覆盖：${method} ${path}`, data: null }) })
        return
      }
      await route.fulfill({ status: result.status, contentType: 'application/json', body: JSON.stringify(result.body) })
    })

    page.on('requestfailed', (req) => {
      if (req.url().includes('/api/')) problems.failed.push(`${req.method()} ${req.url()}`)
    })

    await page.goto(`${base}${path}`, { waitUntil: 'domcontentloaded' })
    return { context, page, problems }
  }

  const helpers = {
    settle: (page, ms = 900) => page.waitForTimeout(ms),
    // 等到页面上出现某段文字（最多 15 秒）
    waitText: (page, text, timeout = 15_000) => page.getByText(text, { exact: false }).first().waitFor({ state: 'visible', timeout }),
  }

  async function shoot(path, { name, viewports = ['1440', '390'], fullPage = false, settle = 900, waitFor, actions, reducedMotion = false, token = true } = {}) {
    const slug = (name ?? (path.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'page')).toLowerCase()
    mkdirSync(out, { recursive: true })
    const results = []
    for (const vp of viewports) {
      const { context, page, problems } = await openPage(path, vp, { token, reducedMotion })
      try {
        await page.waitForLoadState('networkidle').catch(() => {})
        if (waitFor) await helpers.waitText(page, waitFor)
        if (typeof actions === 'function') await actions(page, helpers)
        await page.waitForTimeout(settle)
        const metrics = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          clientWidth: document.documentElement.clientWidth,
          url: `${location.pathname}${location.search}`,
          textLength: (document.body?.innerText ?? '').replace(/\s+/g, '').length,
          nodes: document.querySelectorAll('#app *').length,
        }))
        const file = join(out, `${slug}-${vp}.png`)
        await page.screenshot({ path: file, fullPage })
        const result = {
          viewport: vp,
          file,
          url: metrics.url,
          overflow: metrics.scrollWidth > metrics.clientWidth ? `${metrics.scrollWidth} > ${metrics.clientWidth}` : '',
          // 空白页：#app 里几乎没有节点，或整页可见文字不足 10 个字——截图会是纯色，工具必须报出来
          blank: metrics.nodes < 5 || metrics.textLength < 10 ? `节点 ${metrics.nodes}，可见文字 ${metrics.textLength} 字` : '',
          console: [...problems.console],
          warnings: [...new Set(problems.warnings)],
          unmocked: [...problems.unmocked],
          failed: [...problems.failed],
        }
        result.ok = !result.blank && !result.overflow && !result.console.length && !result.unmocked.length && !result.failed.length
        results.push(result)
      } finally {
        await context.close()
      }
    }
    reports.push({ path, name: slug, results })
    if (!quiet) {
      for (const r of results) {
        const flags = [
          r.blank && `空白页（${r.blank}）`,
          r.overflow && `横向溢出 ${r.overflow}`,
          r.console.length && `控制台错误 ${r.console.length}`,
          r.unmocked.length && `未 mock ${r.unmocked.length}`,
          r.failed.length && `请求失败 ${r.failed.length}`,
          r.warnings.length && `警告 ${r.warnings.length}`,
        ].filter(Boolean)
        console.log(`${r.ok ? '✓' : '✗'} ${slug}-${r.viewport}  ${r.url}  ${flags.join('；')}`)
        for (const line of [...r.console, ...r.unmocked.map((u) => `未 mock：${u}`), ...r.failed.map((u) => `请求失败：${u}`), ...r.warnings.map((w) => `警告：${w}`)]) console.log(`    ${line}`)
        console.log(`    ${r.file}`)
      }
    }
    return results
  }

  // 底层页面打开：契约冒烟脚本用来执行 e2e 用例里的交互与断言
  async function open(path, { vp = '1440', token = true, reducedMotion = false } = {}) {
    const { context, page, problems } = await openPage(path, vp, { token, reducedMotion })
    await page.waitForLoadState('networkidle').catch(() => {})
    return { context, page, problems, close: () => context.close() }
  }

  let closed = false
  async function close() {
    if (closed) return
    closed = true
    await browser.close().catch(() => {})
    server.closeAllConnections?.()
    await new Promise((done) => server.close(done))
    rmSync(dir, { recursive: true, force: true })
  }

  return { shoot, open, close, rebuild, loginAs, helpers, reports, base, store, broadcast, dir }
}

// 命令行入口
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2)
  const opt = (key, fallback) => {
    const i = args.indexOf(`--${key}`)
    return i >= 0 ? args[i + 1] : fallback
  }
  const flag = (key) => args.includes(`--${key}`)
  // Git Bash（MSYS）会把以 / 开头的参数改写成 Windows 路径（"/platform/dashboard" → "E:/tools-env/…/platform/dashboard"）。
  // 这里只取路径末段还原；稳妥的写法是前置 MSYS_NO_PATHCONV=1。
  const asRoute = (value) => {
    if (!value || value.startsWith('/')) return value
    const match = /[A-Za-z]:[\\/].*[\\/]((platform|station|m)([\\/].*)?)$/.exec(value)
    return match ? `/${match[1].replace(/\\/g, '/')}` : value
  }
  const paths = opt('path', '/').split(',').map(asRoute).filter(Boolean)
  const session = await launch({ role: opt('role', 'PLATFORM_ADMIN'), out: resolve(opt('out', OUT_ROOT)), quiet: flag('quiet') })
  let failed = false
  try {
    for (const path of paths) {
      const results = await session.shoot(path, {
        name: opt('name', undefined),
        viewports: opt('viewports', '1440,390').split(','),
        fullPage: flag('full'),
        token: !flag('no-token'),
        reducedMotion: flag('reduced'),
        waitFor: opt('wait', undefined),
      })
      for (const r of results) if (!r.ok) failed = true
    }
  } finally {
    await session.close()
  }
  process.exit(failed ? 1 : 0)
}
