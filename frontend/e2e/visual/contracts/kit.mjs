// 契约冒烟共用工具：把 e2e 用例（ft-01..ft-10）依赖的选择器、文案与交互在 mock 上跑一遍。
// Docker 未运行时这是保护验收契约的手段；页面改版不得让这里的交互失败。
import { mkdtempSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export const sleep = (ms) => new Promise((done) => setTimeout(done, ms))

export async function expectVisible(locator, message, timeout = 15_000) {
  try {
    await locator.first().waitFor({ state: 'visible', timeout })
  } catch {
    throw new Error(`${message}：元素未出现 ${locator}`)
  }
}

export async function expectHidden(locator, message, timeout = 10_000) {
  try {
    await locator.first().waitFor({ state: 'hidden', timeout })
  } catch {
    throw new Error(`${message}：元素未隐藏 ${locator}`)
  }
}

export async function expectText(locator, text, message, timeout = 15_000) {
  const target = locator.first()
  const deadline = Date.now() + timeout
  let content = ''
  while (Date.now() < deadline) {
    try {
      content = await target.innerText({ timeout: 1_000 })
      if (content.includes(text)) return
    } catch {
      // 元素尚未出现或正在重渲染，继续等
    }
    await sleep(150)
  }
  throw new Error(`${message}：期望包含「${text}」，实际「${content.replace(/\s+/g, ' ').slice(0, 160)}」`)
}

export async function expectUrl(page, pattern, message, timeout = 15_000) {
  try {
    await page.waitForURL(pattern, { timeout })
  } catch {
    throw new Error(`${message}：当前地址 ${page.url()}`)
  }
}

// 可见的扫码输入框（同一页面可能存在隐藏的页签面板）
export function scanInput(page) {
  return page.locator('.sems-scan-input__input input:visible').first()
}

// 连续扫码：扫码枪式（输入 + 回车），每只确认已进入清单后再继续
export async function scanCodes(page, codes) {
  const input = scanInput(page)
  await input.waitFor({ state: 'visible', timeout: 15_000 })
  for (const code of codes) {
    await input.fill(code)
    await input.press('Enter')
    await expectVisible(page.locator('.sems-scan-list__item', { hasText: code }), `扫码 ${code} 未进入清单`, 8_000)
  }
}

// 点击批量提交并等待对应接口响应；返回 BatchResult（非 0 码直接失败）
export async function submitBatch(page, buttonText, urlPart) {
  const waiting = page.waitForResponse(
    (res) => res.request().method() === 'POST' && res.url().includes(urlPart),
    { timeout: 25_000 },
  )
  await page.locator('.sems-batch-scan__submit button:visible', { hasText: buttonText }).first().click()
  const response = await waiting
  const body = await response.json()
  if (body.code !== 0) throw new Error(`${urlPart} 返回 ${body.code}：${body.message}`)
  return body.data
}

// Element Plus 下拉：点击触发器后在可见的下拉层中选择文本；选完等下拉收起
export async function pickOption(page, trigger, text) {
  await trigger.click()
  const option = page.locator('.el-select-dropdown:visible .el-select-dropdown__item', { hasText: text }).first()
  await option.waitFor({ state: 'visible', timeout: 10_000 })
  await option.click()
  await page
    .locator('.el-select-dropdown:visible')
    .first()
    .waitFor({ state: 'hidden', timeout: 5_000 })
    .catch(() => {})
}

export function formItem(scope, label) {
  return scope.locator('.el-form-item').filter({ hasText: label }).first()
}

export function visibleDialog(page) {
  return page.locator('.el-dialog:visible').first()
}

export function visibleMessageBox(page) {
  return page.locator('.el-message-box:visible').first()
}

export async function waitOrderStatus(page, status) {
  await page.locator(`.sems-order-info [data-status="${status}"]`).waitFor({ state: 'visible', timeout: 20_000 })
}

// 登录页交互（验证码由 mock 接受任意值；页面加载到验证码图片后填表）
export async function loginViaUi(page, { phone, password }) {
  await expectVisible(page.getByPlaceholder('请输入 11 位手机号'), '登录页未出现手机号输入框')
  await page.getByPlaceholder('请输入 11 位手机号').fill(phone)
  await page.getByPlaceholder('请输入密码').fill(password)
  await page.getByPlaceholder('请输入验证码').fill('0000')
  await page.getByRole('button', { name: '登录', exact: true }).click()
  await expectUrl(page, (url) => !url.pathname.startsWith('/login'), '登录后未离开登录页', 15_000)
}

export function checkProblems(problems, label = '页面') {
  if (problems.console.length) throw new Error(`${label}控制台错误：${problems.console.join(' | ')}`)
  if (problems.unmocked.length) throw new Error(`${label}存在未 mock 的请求：${problems.unmocked.join(' | ')}`)
  if (problems.failed.length) throw new Error(`${label}请求失败：${problems.failed.join(' | ')}`)
}

export async function checkNoOverflow(page, label = '页面') {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }))
  if (metrics.scrollWidth > metrics.clientWidth) {
    throw new Error(`${label}横向溢出：${metrics.scrollWidth} > ${metrics.clientWidth}`)
  }
}

// ---- mock 数据造数（与 e2e/helpers/api.js 的同名动作等价）----

export function as(store, token) {
  store.setActorFromToken(token)
}

export function createBags(store, { stationId = 1, count = 1, spec = 'M' } = {}) {
  const res = store.handle('POST', '/bags/batch', new URLSearchParams(), { stationId, spec, count })
  if (res.body.code !== 0) throw new Error(`建档失败：${res.body.message}`)
  return res.body.data.bagCodes
}

export function stockIn(store, bagCodes) {
  const res = store.handle('POST', '/bags/stock-in', new URLSearchParams(), { bagCodes })
  if (res.body.code !== 0) throw new Error(`入库失败：${res.body.message}`)
  return res.body.data
}

export function borrow(store, bagCode, { userId = 7, orderType = 'PICKUP' } = {}) {
  as(store, `mock.USER.${userId}`)
  const res = store.handle('POST', '/orders', new URLSearchParams(), { bagCode, orderType })
  if (res.body.code !== 0) throw new Error(`取袋失败：${res.body.message}`)
  return res.body.data
}

export function startOrder(store, orderNo, { userId = 7 } = {}) {
  as(store, `mock.USER.${userId}`)
  const res = store.handle('POST', `/orders/${orderNo}/start`, new URLSearchParams(), {
    pickupCodes: 'A12,B34',
    parcelCount: 2,
  })
  if (res.body.code !== 0) throw new Error(`启用登记失败：${res.body.message}`)
  return res.body.data
}

export function recycle(store, bagCodes, { stationId = 1 } = {}) {
  as(store, `mock.STATION_ADMIN.${stationId === 1 ? 2 : stationId === 2 ? 3 : 4}`)
  const res = store.handle('POST', '/recycles', new URLSearchParams(), { bagCodes })
  if (res.body.code !== 0) throw new Error(`回收失败：${res.body.message}`)
  return res.body.data
}

export function createAllocation(store, fromStationId, toStationId, plannedCount) {
  const res = store.handle('POST', '/allocations', new URLSearchParams(), { fromStationId, toStationId, plannedCount, remark: '契约冒烟造数' })
  if (res.body.code !== 0) throw new Error(`创建调拨单失败：${res.body.message}`)
  return res.body.data
}

export function dispatchAllocation(store, allocationId, bagCodes, finish = false, stationId = 1) {
  as(store, `mock.STATION_ADMIN.${stationId === 1 ? 2 : 3}`)
  const res = store.handle('POST', `/allocations/${allocationId}/dispatch`, new URLSearchParams(), { bagCodes, finish })
  if (res.body.code !== 0) throw new Error(`调拨出库失败：${res.body.message}`)
  return res.body.data
}

// 下载断言用：保存到临时目录并返回文件名与大小
export async function saveDownload(download) {
  const name = download.suggestedFilename()
  const file = join(mkdtempSync(join(tmpdir(), 'sems-contract-')), name)
  await download.saveAs(file)
  return { name, size: statSync(file).size }
}

export function createRunner(title) {
  const cases = []
  return {
    case(name, fn) {
      cases.push({ name, fn })
    },
    async run() {
      let failed = 0
      for (const item of cases) {
        const t0 = Date.now()
        try {
          await item.fn()
          console.log(`✓ ${item.name}  (${Date.now() - t0}ms)`)
        } catch (err) {
          failed += 1
          console.log(`✗ ${item.name}\n    ${String(err?.message ?? err).split('\n').slice(0, 8).join('\n    ')}`)
        }
      }
      console.log(`\n${title}：${cases.length - failed}/${cases.length} 通过`)
      return failed
    },
  }
}
