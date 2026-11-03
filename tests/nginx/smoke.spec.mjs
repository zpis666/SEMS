// T4 闭环冒烟（NFR-DEP-05，SDS 11.7）：经 Nginx（https://localhost:18443）走通取件主链与寄件主链。
//   取件：用户登录 → /m/bag/{袋码} 取袋 → 启用登记 → 申报归还 → 站管回收（POST /recycles，T06）
//   寄件：用户取袋（SEND）→ 启用登记（快递信息，手机号掩码）→ 站点直投回收（站管，T06）
// 两个视口（1440×900、390×844）各执行一次，各自造数。造数（站点、站管、袋、用户）经 API 完成，
// 页面操作一律走 UI；站管与平台页通过 sessionStorage 注入令牌（不额外走登录页）。
// 不写入任何口令、令牌或手机号明文；截图落到 文档/测试附件/2026-11-03/nginx/screenshots/。
// console.error、pageerror（含 CSP 违规）必须为 0。
// 依赖取自 frontend/node_modules（见 playwright.config.mjs 的说明）。
import { mkdirSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from '../../frontend/node_modules/@playwright/test/index.mjs'
import { login, newCaptcha, randomPassword, randomPhone, request } from '../api/lib/client.mjs'
import { captchaAnswer } from '../api/lib/captcha.mjs'
import { getAccount } from '../api/lib/accounts.mjs'
import { sleep } from '../api/lib/env.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO = resolve(HERE, '..', '..')
const SHOT_DIR = join(REPO, '文档', '测试附件', '2026-11-03', 'nginx', 'screenshots')
// 步骤记录目录：每个视口一个文件 steps-{project}.json（两个视口分别写，避免互相覆盖）
const STEP_DIR = process.env.SEMS_NGX_STEPS ?? join(HERE, '..', 'evidence', 'nginx', 'smoke')
mkdirSync(SHOT_DIR, { recursive: true })
mkdirSync(STEP_DIR, { recursive: true })

const steps = []
const log = (project, step, detail = {}) => steps.push({ project, step, ...detail })

// ---- API（造数与核对）-------------------------------------------------------

async function api(method, path, { token, body } = {}) {
  const r = await request(method, path, { token, body })
  if (r.code !== 0) throw new Error(`${method} ${path} 失败：${r.code} ${r.message}`)
  return r.data
}

// 登录（API）：限流（HTTP 429 或 5001）时等待 65 秒重试
async function apiLogin(phone, password) {
  for (let attempt = 1; ; attempt += 1) {
    const r = await login(phone, password)
    if (r.code === 0) return r.data.token
    if ((r.code === 5001 || r.status === 429) && attempt < 5) {
      await sleep(65_000)
      continue
    }
    throw new Error(`登录失败：${r.code} ${r.message}`)
  }
}

async function createStation(platformToken, stationCode, name) {
  await api('POST', '/stations', {
    token: platformToken,
    body: { stationCode, name, address: 'T4 冒烟测试地址', openHours: '08:00-20:00', warnThreshold: 0 },
  })
  const found = (await api('GET', '/stations', { token: platformToken })).find((s) => s.stationCode === stationCode)
  if (!found) throw new Error(`站点 ${stationCode} 创建后未找到`)
  return found
}

// 站管：平台创建（初始口令只返回一次）→ 首次登录 → 强制改密 → 重新登录
async function createStationAdmin(platformToken, stationId, nickname) {
  const phone = randomPhone('133')
  const created = await api('POST', '/users', { token: platformToken, body: { phone, nickname, role: 'STATION_ADMIN', stationId } })
  const first = await apiLogin(phone, created.initialPassword)
  const next = randomPassword()
  await api('PUT', '/users/me/password', { token: first, body: { oldPassword: created.initialPassword, newPassword: next } })
  return apiLogin(phone, next)
}

// 用户自助注册（口令只在内存中）
async function registerUser(nickname) {
  const phone = randomPhone('139')
  const password = randomPassword()
  const captcha = await newCaptcha()
  await api('POST', '/auth/register', {
    body: { phone, password, nickname, captchaId: captcha.captchaId, captchaCode: captcha.captchaCode },
  })
  return { phone, password }
}

async function bagStatus(platformToken, bagCode) {
  return (await api('GET', `/bags/${bagCode}`, { token: platformToken })).status
}

// ---- 页面辅助 ---------------------------------------------------------------

async function contextFor(browser, testInfo, token) {
  const u = testInfo.project.use
  const context = await browser.newContext({
    viewport: u.viewport,
    isMobile: u.isMobile,
    hasTouch: u.hasTouch,
    deviceScaleFactor: 1,
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
    ignoreHTTPSErrors: true,
    baseURL: u.baseURL,
  })
  if (token) {
    await context.addInitScript((t) => {
      try {
        sessionStorage.setItem('sems.token', t)
      } catch {
        // 存储不可用时页面按未登录处理，用例在断言处失败
      }
    }, token)
  }
  return context
}

function watchErrors(page) {
  const errors = []
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => {
    if (m.type() !== 'error') return
    const at = m.location()?.url ? ` @${m.location().url}` : ''
    errors.push(`console: ${m.text()}${at}`)
  })
  return errors
}

// 登录页验证码：监听页面自身发出的 GET /api/v1/auth/captcha，取最新一次的 captchaId
function watchCaptcha(page) {
  const state = { last: null }
  page.on('response', (res) => {
    if (res.request().method() !== 'GET' || !res.url().includes('/api/v1/auth/captcha')) return
    res
      .json()
      .then((json) => {
        state.last = json
      })
      .catch(() => {})
  })
  return state
}

async function uiLogin(page, phone, password, cap) {
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    const deadline = Date.now() + 15_000
    while (!cap.last && Date.now() < deadline) await page.waitForTimeout(100)
    const c = cap.last
    if (!c || (c.code !== 0 && c.code !== 5001)) throw new Error(`验证码获取失败：${c?.code}`)
    if (c.code === 5001) {
      await sleep(65_000)
      cap.last = null
      await page.reload({ waitUntil: 'domcontentloaded' })
      continue
    }
    const answer = await captchaAnswer(c.data.captchaId)
    await page.getByPlaceholder('请输入 11 位手机号').fill(phone)
    await page.getByPlaceholder('请输入密码').fill(password)
    await page.getByPlaceholder('请输入验证码').fill(answer)
    await page.getByRole('button', { name: '登录', exact: true }).click()
    const left = await page
      .waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 15_000 })
      .then(() => true)
      .catch(() => false)
    if (left) return
    const alert = ((await page.locator('.sems-login__alert').textContent().catch(() => '')) ?? '').trim()
    if (/过于频繁/.test(alert) && attempt < 4) {
      await sleep(65_000)
      cap.last = null
      await page.reload({ waitUntil: 'domcontentloaded' })
      continue
    }
    throw new Error(`登录未跳转（页面提示：${alert || '无'}）`)
  }
  throw new Error('登录重试次数用尽')
}

async function shot(page, testInfo, name) {
  await page.waitForTimeout(400)
  const tag = testInfo.project.name === 'mobile' ? '390' : '1440'
  const file = join(SHOT_DIR, `NGX-${tag}-${name}.png`)
  await page.screenshot({ path: file, fullPage: false })
  return `文档/测试附件/2026-11-03/nginx/screenshots/${basename(file)}`
}

async function expectNoOverflow(page) {
  const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }))
  expect(m.sw, '页面横向溢出（scrollWidth 应不大于 clientWidth）').toBeLessThanOrEqual(m.cw)
}

async function waitStatus(page, status) {
  await page.locator(`.sems-order-info [data-status="${status}"]`).waitFor({ state: 'visible', timeout: 20_000 })
}

// Element Plus 下拉：点击触发器后在可见下拉层中选择文本
async function pickOption(page, trigger, text) {
  await trigger.click()
  const option = page.locator('.el-select-dropdown:visible .el-select-dropdown__item', { hasText: text }).first()
  await option.waitFor({ state: 'visible' })
  await option.click()
  await page
    .locator('.el-select-dropdown:visible')
    .first()
    .waitFor({ state: 'hidden', timeout: 5_000 })
    .catch(() => {})
}

async function scanCodes(page, codes) {
  const input = page.locator('.sems-scan-input__input input:visible').first()
  await input.waitFor({ state: 'visible' })
  for (const code of codes) {
    await input.fill(code)
    await input.press('Enter')
    await expect(page.locator('.sems-scan-list__item', { hasText: code }).first()).toBeVisible()
  }
}

async function submitBatch(page, buttonText, urlPart) {
  const response = page.waitForResponse(
    (res) => res.request().method() === 'POST' && res.url().includes(urlPart),
    { timeout: 25_000 },
  )
  await page.locator('.sems-batch-scan__submit button:visible', { hasText: buttonText }).first().click()
  const body = await (await response).json()
  if (body.code !== 0) throw new Error(`${urlPart} 返回 ${body.code}：${body.message}`)
  return body.data
}

async function takeBag(page, testInfo, bagCode, purpose, name) {
  await page.goto(`/m/bag/${bagCode}`)
  await expect(page.locator('.sems-confirm .sems-bag-card')).toContainText(bagCode, { timeout: 20_000 })
  await shot(page, testInfo, `${name}-bag-confirm`)
  await page.locator(`[data-testid="purpose-${purpose}"]`).click()
  await page.getByRole('button', { name: '确认取袋', exact: true }).click()
  const success = page.locator('.sems-result-card.is-success')
  await expect(success).toBeVisible({ timeout: 20_000 })
  const orderNo = (await page.locator('.sems-result__order .sems-code').first().innerText()).trim()
  expect(orderNo, '结果卡应显示订单号').not.toBe('')
  await shot(page, testInfo, `${name}-result-card`)
  return orderNo
}

// ---- 用例 -------------------------------------------------------------------

test.describe.configure({ mode: 'serial' })

test.describe('NFR-DEP-05 经 Nginx 的闭环冒烟', () => {
  let platformToken

  test.beforeAll(async () => {
    const acc = getAccount('ngx-admin')
    platformToken = await apiLogin(acc.phone, acc.password)
  })

  test.afterEach(async ({}, testInfo) => {
    const project = testInfo.project.name
    const mine = steps.filter((s) => s.project === project)
    writeFileSync(join(STEP_DIR, `steps-${project}.json`), `${JSON.stringify(mine, null, 2)}\n`, 'utf8')
  })

  test('取件主链与寄件主链', async ({ browser }, testInfo) => {
    const project = testInfo.project.name
    const tag = project === 'mobile' ? 'M' : 'D'
    const suffix = Date.now().toString(36).slice(-5).toUpperCase()

    // 1. 造数（API）：两个站点、东站站管、两只袋（入库）、用户
    const stA = await createStation(platformToken, `NGX${tag}A${suffix}`, `冒烟站A${tag}${suffix}`)
    const stB = await createStation(platformToken, `NGX${tag}B${suffix}`, `冒烟站B${tag}${suffix}`)
    const adminToken = await createStationAdmin(platformToken, stA.id, `冒烟站管${tag}`)
    const created = await api('POST', '/bags/batch', { token: platformToken, body: { stationId: stA.id, spec: 'M', count: 2 } })
    const [bagP, bagS] = created.bagCodes
    await api('POST', '/bags/stock-in', { token: adminToken, body: { bagCodes: [bagP, bagS] } })
    const user = await registerUser(`冒烟用户${tag}`)
    log(project, 'setup', { stations: [stA.stationCode, stB.stationCode], bags: [bagP, bagS] })

    // 2. 取件主链：用户（UI 登录）
    const userCtx = await contextFor(browser, testInfo, null)
    const up = await userCtx.newPage()
    const uErrors = watchErrors(up)
    const cap = watchCaptcha(up)
    try {
      await up.goto(`/m/bag/${bagP}`)
      await expect(up, '未登录扫码应回到登录页并带回跳参数').toHaveURL(/\/login\?redirect=/)
      log(project, 'login-redirect', { ok: true })
      await shot(up, testInfo, 'login')
      await uiLogin(up, user.phone, user.password, cap)
      log(project, 'user-login', { ok: true })

      const pickupNo = await takeBag(up, testInfo, bagP, 'PICKUP', 'pickup')
      log(project, 'pickup-borrow', { orderNo: pickupNo })

      await up.goto(`/m/orders/${pickupNo}`)
      await waitStatus(up, 'PENDING_USE')
      await up.getByPlaceholder('字母、数字或逗号，如 A12,B34').fill('A12,B34')
      await up.getByPlaceholder('1~10').fill('2')
      await up.getByRole('button', { name: '提交启用登记', exact: true }).click()
      await waitStatus(up, 'IN_USE')
      await shot(up, testInfo, 'order-in-use')
      log(project, 'pickup-start', { ok: true })

      await pickOption(up, up.locator('.sems-station-select .el-select__wrapper').first(), stB.name)
      await up.getByRole('button', { name: '申报归还', exact: true }).click()
      await expect(up.locator('.el-message-box:visible').first()).toBeVisible()
      await up.locator('.el-message-box:visible').first().getByRole('button', { name: '确认申报', exact: true }).click()
      await waitStatus(up, 'RETURNING')
      await shot(up, testInfo, 'order-returning')
      log(project, 'pickup-return', { ok: true })
      await expectNoOverflow(up)

      // 3. 站管回收（站管 A 令牌注入；跨站允许，T06 不要求确认站 = 申报站）
      const adminCtx = await contextFor(browser, testInfo, adminToken)
      const sp = await adminCtx.newPage()
      const sErrors = watchErrors(sp)
      try {
        await sp.goto('/station/recycle')
        await scanCodes(sp, [bagP])
        const r1 = await submitBatch(sp, '提交回收', '/api/v1/recycles')
        expect(r1, '回收结果').toMatchObject({ total: 1, success: 1, failed: 0 })
        await shot(sp, testInfo, 'recycle-result')
        expect(await bagStatus(platformToken, bagP), '取件袋回收后应为回收消毒中').toBe('RECYCLING')
        log(project, 'pickup-recycle', { ok: true })
        expect(sErrors, '站管页 console 错误').toEqual([])
      } finally {
        await adminCtx.close()
      }

      // 4. 寄件主链：用户取寄件袋 → 启用登记（快递、运单号、收件人手机号掩码）
      const sendNo = await takeBag(up, testInfo, bagS, 'SEND', 'send')
      log(project, 'send-borrow', { orderNo: sendNo })
      await up.goto(`/m/orders/${sendNo}`)
      await waitStatus(up, 'PENDING_USE')
      const tracking = `SF${Date.now().toString().slice(-10)}`
      const recipient = '13900001111'
      await pickOption(up, up.locator('.sems-start-form .el-select__wrapper').first(), '顺丰')
      await up.getByPlaceholder('8~30 位字母或数字').fill(tracking)
      await up.getByPlaceholder('1~20 个字符').fill('收件人甲')
      await up.getByPlaceholder('11 位手机号，提交后只显示掩码').fill(recipient)
      await up.getByRole('button', { name: '提交启用登记', exact: true }).click()
      await waitStatus(up, 'IN_USE')
      const info = await up.locator('.sems-order-info').innerText()
      expect(info, '收件人手机号应显示掩码').toContain('139****1111')
      expect(info, '不应回显收件人手机号明文').not.toContain(recipient)
      await shot(up, testInfo, 'send-in-use')
      await expectNoOverflow(up)
      log(project, 'send-start', { ok: true, masked: true })

      // 5. 寄件主链：站点直投回收（T06，IN_USE → RECYCLING）
      const adminCtx2 = await contextFor(browser, testInfo, adminToken)
      const sp2 = await adminCtx2.newPage()
      const sErrors2 = watchErrors(sp2)
      try {
        await sp2.goto('/station/recycle')
        await scanCodes(sp2, [bagS])
        const r2 = await submitBatch(sp2, '提交回收', '/api/v1/recycles')
        expect(r2, '直投回收结果').toMatchObject({ total: 1, success: 1, failed: 0 })
        await shot(sp2, testInfo, 'send-recycle-result')
        expect(await bagStatus(platformToken, bagS), '寄件袋直投回收后应为回收消毒中').toBe('RECYCLING')
        log(project, 'send-direct-drop-recycle', { ok: true })
        expect(sErrors2, '站管页 console 错误').toEqual([])
      } finally {
        await adminCtx2.close()
      }

      // 6. 用户扫码页：加载摄像头组件（含 jsQR 降级链的脚本，须在 CSP 下可加载；不实际取流，无摄像头设备）
      await up.goto('/m/scan')
      await up.waitForLoadState('networkidle')
      await expect(up.locator('body')).not.toBeEmpty()
      log(project, 'scan-page-load', { ok: true, camera: 'not-exercised' })
      expect(uErrors, '用户端 console 错误（含 CSP 违规）').toEqual([])

      // 7. 平台：数据看板（ECharts，令牌注入）与 WebSocket（wss://…/ws 首帧 AUTH_OK）
      const platCtx = await contextFor(browser, testInfo, platformToken)
      const pp = await platCtx.newPage()
      const pErrors = watchErrors(pp)
      const wsAuthOk = []
      pp.on('websocket', (ws) => {
        ws.on('framereceived', (f) => {
          if (typeof f.payload === 'string' && f.payload.includes('AUTH_OK')) wsAuthOk.push(ws.url())
        })
      })
      try {
        await pp.goto('/platform/dashboard')
        await expect(pp).toHaveURL(/\/platform\/dashboard$/)
        await pp.waitForLoadState('networkidle')
        await pp.waitForTimeout(1500)
        await shot(pp, testInfo, 'dashboard')
        await expect.poll(() => wsAuthOk.length, { timeout: 15_000 }).toBeGreaterThan(0)
        log(project, 'dashboard', { ok: true, wsUrl: wsAuthOk[0]?.replace(/^(wss?:\/\/)[^/]+/, '$1<host>') })

        // 台账：二维码预览（blob: 图片）
        await pp.goto('/platform/bags')
        await pp.getByRole('button', { name: '详情', exact: true }).first().click()
        const qr = pp.locator('[data-testid="bag-qrcode"]')
        await expect(qr).toBeVisible({ timeout: 20_000 })
        await expect.poll(async () => qr.getAttribute('src'), { timeout: 15_000 }).toMatch(/^blob:/)
        await expect.poll(() => qr.evaluate((img) => img.naturalWidth), { timeout: 15_000 }).toBeGreaterThan(0)
        log(project, 'bag-qrcode-preview', { ok: true })
        expect(pErrors, '平台页 console 错误（含 CSP 违规）').toEqual([])
      } finally {
        await platCtx.close()
      }
    } finally {
      await userCtx.close()
    }
  })
})
