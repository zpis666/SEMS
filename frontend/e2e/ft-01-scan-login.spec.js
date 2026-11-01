// FT-01：未登录访问 /m/bag/{bagCode} → 登录 → 回跳 → 取袋 → 结果卡（390×844）
// 补充：结果卡出现订单号；刷新后订单在"我的订单"进行中分组（默认页签"待启用"）。
import { expect, test } from '@playwright/test'
import { SEED } from './helpers/accounts.js'
import { createBags, freshUser, seedSession, stockIn, stationByCode } from './helpers/api.js'
import { captchaWatch, uiLogin } from './helpers/login.js'
import { collectPageErrors, hasNoOverflow, newContextFor, scrollMetrics } from './helpers/session.js'
import { snap } from './helpers/shot.js'

test.describe('FT-01 扫码取袋（390×844）', () => {
  test.skip(({ isMobile }) => !isMobile, '仅 390×844 项目执行')

  test('未登录扫码回跳并完成取袋', async ({ browser }, testInfo) => {
    const platform = await seedSession('platform')
    const eastAdmin = await seedSession('eastAdmin')
    const east = await stationByCode(platform.token, SEED.eastAdmin.stationCode)
    const [bagCode] = await createBags(platform.token, east.id, 1)
    await stockIn(eastAdmin.token, [bagCode])
    const user = await freshUser('FT01用户')

    const context = await newContextFor(browser, testInfo)
    const page = await context.newPage()
    const errors = collectPageErrors(page)
    try {
      captchaWatch(page)
      // 1. 未登录：守卫把二维码落地页导向登录页，并带回跳参数
      await page.goto(`/m/bag/${bagCode}`)
      // vue-router 不对查询值中的 "/" 编码，解码后 redirect 等价于 /m/bag/{bagCode}
      await expect(page).toHaveURL(/\/login\?redirect=/)
      expect(new URL(page.url()).searchParams.get('redirect')).toBe(`/m/bag/${bagCode}`)
      await snap(page, testInfo, 'FT-01', 'login-redirect')

      // 2. 登录后回到原袋码页
      await uiLogin(page, { phone: user.phone, password: user.password })
      await expect(page).toHaveURL(new RegExp(`/m/bag/${bagCode}$`))
      await expect(page.locator('.sems-confirm .sems-bag-card')).toBeVisible()
      await expect(page.locator('.sems-confirm .sems-bag-card')).toContainText(bagCode)
      await snap(page, testInfo, 'FT-01', 'bag-confirm')

      // 3. 取件并确认
      await page.locator('[data-testid="purpose-PICKUP"]').click()
      await page.getByRole('button', { name: '确认取袋', exact: true }).click()
      const success = page.locator('.sems-result-card.is-success')
      await expect(success).toBeVisible({ timeout: 20_000 })
      const orderNo = (await page.locator('.sems-result__order .sems-code').first().innerText()).trim()
      expect(orderNo, '结果卡应显示订单号').not.toBe('')
      await snap(page, testInfo, 'FT-01', 'result-card')

      // 4. 刷新后订单出现在"我的订单"的进行中分组（待启用）
      await page.goto('/m/orders')
      await page.reload({ waitUntil: 'domcontentloaded' })
      await expect(page.locator('.sems-orders__tab.is-active')).toContainText('待启用')
      await expect(page.locator('.sems-order-card', { hasText: orderNo })).toBeVisible()
      await snap(page, testInfo, 'FT-01', 'orders-in-progress')

      const metrics = await scrollMetrics(page)
      expect(hasNoOverflow(metrics), `横向滚动：${JSON.stringify(metrics)}`).toBe(true)
      expect(errors, '页面 console 错误').toEqual([])
    } finally {
      await context.close()
    }
  })
})
