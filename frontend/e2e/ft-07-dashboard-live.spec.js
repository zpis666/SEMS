// FT-07：平台数据看板 4 张图渲染；另一浏览器上下文中用户取袋后，看板"今日取袋数"在 10 秒内自动刷新（1440×900）
// 两个上下文：平台（看板，sessionStorage 注入令牌）与用户（扫码取袋页面，手输袋码，真实点击确认）。
import { expect, test } from '@playwright/test'
import { SEED } from './helpers/accounts.js'
import { createBags, freshUser, seedSession, stationByCode, stockIn } from './helpers/api.js'
import { collectPageErrors, hasNoOverflow, newContextFor, scrollMetrics } from './helpers/session.js'
import { snap } from './helpers/shot.js'
import { parseCount } from './helpers/ui.js'

const KPI_LABEL = '今日取袋数'

function kpiValue(page) {
  return page
    .locator('.sems-stat-card', { hasText: KPI_LABEL })
    .locator('.sems-stat-card__value')
    .innerText()
    .then(parseCount)
    .catch(() => 0)
}

test.describe('FT-07 数据看板与实时刷新（1440×900）', () => {
  test.skip(({ isMobile }) => isMobile, '仅 1440×900 项目执行')

  test('四张图渲染，用户取袋后"今日取袋数"在 10 秒内刷新', async ({ browser }, testInfo) => {
    const platform = await seedSession('platform')
    const eastAdmin = await seedSession('eastAdmin')
    const east = await stationByCode(platform.token, SEED.eastAdmin.stationCode)
    const [bagCode] = await createBags(platform.token, east.id, 1)
    await stockIn(eastAdmin.token, [bagCode])

    const boardCtx = await newContextFor(browser, testInfo, { token: platform.token })
    const board = await boardCtx.newPage()
    const boardErrors = collectPageErrors(board)
    const user = await freshUser('FT07用户')
    const userCtx = await newContextFor(browser, testInfo, { token: user.token })
    const userPage = await userCtx.newPage()
    const userErrors = collectPageErrors(userPage)
    try {
      // 1. 看板：KPI 与 4 张图（订单趋势、各站库存分布、站点周转率、袋状态占比）
      await board.goto('/platform/dashboard')
      await expect(board.locator('.sems-stat-card', { hasText: KPI_LABEL })).toBeVisible()
      await expect(board.locator('.sems-stat-card__skeleton')).toHaveCount(0, { timeout: 20_000 })
      const cards = board.locator('.sems-chart-card')
      await expect(cards).toHaveCount(4)
      for (let i = 0; i < 4; i += 1) {
        await expect(cards.nth(i).locator('canvas').first(), `图表 ${i + 1} 渲染`).toBeVisible({ timeout: 20_000 })
      }
      await snap(board, testInfo, 'FT-07', 'dashboard-charts')
      const before = await kpiValue(board)

      // 2. 另一上下文：用户扫码取袋（手输袋码 → 取件 → 确认）
      await userPage.goto('/m/scan')
      await userPage.waitForSelector('.sems-scan')
      const input = userPage.getByPlaceholder('无法扫码时，手动输入袋码')
      await input.fill(bagCode)
      await input.press('Enter')
      await userPage.waitForSelector('.sems-confirm .sems-bag-card')
      await userPage.locator('[data-testid="purpose-PICKUP"]').click()
      const borrowedAt = Date.now()
      await userPage.getByRole('button', { name: '确认取袋', exact: true }).click()
      await expect(userPage.locator('.sems-result-card.is-success')).toBeVisible({ timeout: 20_000 })

      // 3. 看板在 10 秒内自动刷新（不刷新页面）
      await expect
        .poll(() => kpiValue(board), { message: '今日取袋数应增加 1', timeout: 10_000, intervals: [300, 500, 800] })
        .toBeGreaterThanOrEqual(before + 1)
      expect(Date.now() - borrowedAt, '刷新耗时（毫秒）').toBeLessThanOrEqual(10_000)
      await snap(board, testInfo, 'FT-07', 'dashboard-refreshed')

      const metrics = await scrollMetrics(board)
      expect(hasNoOverflow(metrics), `横向滚动：${JSON.stringify(metrics)}`).toBe(true)
      expect(boardErrors, '看板 console 错误').toEqual([])
      expect(userErrors, '用户端 console 错误').toEqual([])
    } finally {
      await boardCtx.close()
      await userCtx.close()
    }
  })
})
