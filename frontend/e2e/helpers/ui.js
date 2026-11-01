// 页面操作的通用定位与批量扫码动作（选择器对应 BatchScanPanel / ScanInput / Element Plus 结构）。
import { expect } from '@playwright/test'

// 可见的扫码输入框（同一页面可能存在隐藏的页签面板）
export function scanInput(page) {
  return page.locator('.sems-scan-input__input input:visible').first()
}

// 连续扫码：扫码枪式（输入 + 回车），每只确认已进入清单后再继续
export async function scanCodes(page, codes) {
  const input = scanInput(page)
  await input.waitFor({ state: 'visible' })
  for (const code of codes) {
    await input.fill(code)
    await input.press('Enter')
    await expect(page.locator('.sems-scan-list__item', { hasText: code }).first()).toBeVisible()
  }
}

// 点击批量提交并等待对应接口响应；返回 BatchResult（非 0 码直接失败）
export async function submitBatch(page, buttonText, urlPart) {
  const response = page.waitForResponse(
    (res) => res.request().method() === 'POST' && res.url().includes(urlPart),
    { timeout: 25_000 },
  )
  await page.locator('.sems-batch-scan__submit button:visible', { hasText: buttonText }).first().click()
  const body = await (await response).json()
  if (body.code !== 0) throw new Error(`${urlPart} 返回 ${body.code}：${body.message}`)
  return body.data
}

// Element Plus 下拉：点击触发器后在可见的下拉层中选择文本；选完等下拉收起，
// 避免紧接着的下一次选择匹配到正在淡出的旧下拉（否则出现"元素不可见"的偶发失败）
export async function pickOption(page, trigger, text) {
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

// 表单项（按标签文字定位，内部可再找 input / .el-select）
export function formItem(scope, label) {
  return scope.locator('.el-form-item').filter({ hasText: label }).first()
}

// 当前可见的对话框（同一时间只打开一个）
export function visibleDialog(page) {
  return page.locator('.el-dialog:visible').first()
}

export function visibleMessageBox(page) {
  return page.locator('.el-message-box:visible').first()
}

// 订单详情中的状态标记（data-status）
export async function waitOrderStatus(page, status) {
  await page.locator(`.sems-order-info [data-status="${status}"]`).waitFor({ state: 'visible', timeout: 20_000 })
}

// 等待数值类文本（去掉千分位与单位后取数字）
export function parseCount(text) {
  const n = Number(String(text ?? '').replace(/[^\d.-]/g, ''))
  return Number.isFinite(n) ? n : 0
}
