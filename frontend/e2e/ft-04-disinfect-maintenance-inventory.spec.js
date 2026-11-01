// FT-04：站点消毒登记（含不合格）、维修报废、库存盘点（1440×900）
// 造数：袋 X、Y 经用户取件启用后由站管回收（RECYCLING，待消毒）；袋 Z 空闲（待维修报废）；
//       袋 U 由用户持有（配送中，盘点时作为盘盈项）。
import { expect, test } from '@playwright/test'
import { SEED } from './helpers/accounts.js'
import {
  borrow,
  createBags,
  freshUser,
  getBag,
  recycle,
  seedSession,
  startPickup,
  stationByCode,
  stockIn,
} from './helpers/api.js'
import { collectPageErrors, hasNoOverflow, newContextFor, scrollMetrics } from './helpers/session.js'
import { snap } from './helpers/shot.js'
import { scanCodes, submitBatch, visibleDialog, visibleMessageBox } from './helpers/ui.js'

test.describe('FT-04 消毒、维修报废与盘点（1440×900）', () => {
  test.skip(({ isMobile }) => isMobile, '仅 1440×900 项目执行')

  test('消毒含不合格、维修报废、盘点差异', async ({ browser }, testInfo) => {
    const platform = await seedSession('platform')
    const eastAdmin = await seedSession('eastAdmin')
    const east = await stationByCode(platform.token, SEED.eastAdmin.stationCode)
    const [bagX, bagY, bagZ, bagU] = await createBags(platform.token, east.id, 4)
    await stockIn(eastAdmin.token, [bagX, bagY, bagZ, bagU])

    const user = await freshUser('FT04用户')
    for (const code of [bagX, bagY]) {
      const order = await borrow(user.token, code)
      await startPickup(user.token, order.orderNo)
    }
    await borrow(user.token, bagU)
    // 站管回收 X、Y → 回收消毒中（T06）
    await recycle(eastAdmin.token, [bagX, bagY])

    const context = await newContextFor(browser, testInfo, { token: eastAdmin.token })
    const page = await context.newPage()
    const errors = collectPageErrors(page)
    try {
      // 1. 消毒登记：紫外线，X 合格，Y 不合格（须填缺陷说明）
      await page.goto('/station/disinfect')
      await page.locator('.sems-disinfect__method', { hasText: '紫外线' }).click()
      await scanCodes(page, [bagX, bagY])
      const failItem = page.locator('.sems-scan-list__item', { hasText: bagY }).first()
      await failItem.getByText('不合格', { exact: true }).click()
      await failItem.getByPlaceholder('缺陷说明（必填）').fill('外壳破损（FT-04）')
      await snap(page, testInfo, 'FT-04', 'disinfect-list')

      const disinfected = await submitBatch(page, '提交消毒', '/api/v1/disinfections')
      expect(disinfected, '消毒逐袋结果').toMatchObject({ total: 2, success: 2 })
      await expect(page.locator('.sems-batch-result')).toBeVisible()
      await snap(page, testInfo, 'FT-04', 'disinfect-result')
      expect((await getBag(platform.token, bagX)).status, '合格袋回到空闲').toBe('IDLE')
      expect((await getBag(platform.token, bagY)).status, '不合格袋转维修中').toBe('REPAIRING')

      // 2. 维修报废：Z 报修（空闲 → 维修中），再报废（维修中 → 报废）
      await page.goto('/station/maintenance')
      await page.getByRole('button', { name: '报修', exact: true }).click()
      let dialog = visibleDialog(page)
      await dialog.waitFor({ state: 'visible' })
      await dialog.getByPlaceholder('扫码或输入袋码').fill(bagZ)
      await dialog.getByPlaceholder('扫码或输入袋码').press('Tab')
      await dialog.locator('textarea').first().fill('外壳破损（FT-04 报修）')
      await dialog.locator('.el-dialog__footer .el-button', { hasText: '确认报修' }).click()
      await dialog.waitFor({ state: 'hidden' })
      expect((await getBag(platform.token, bagZ)).status).toBe('REPAIRING')

      await page.getByRole('button', { name: '报废', exact: true }).click()
      dialog = visibleDialog(page)
      await dialog.waitFor({ state: 'visible' })
      await dialog.getByPlaceholder('扫码或输入袋码').fill(bagZ)
      await dialog.getByPlaceholder('扫码或输入袋码').press('Tab')
      await dialog.locator('textarea').first().fill('复用后报废（FT-04）')
      await dialog.locator('.el-dialog__footer .el-button', { hasText: '确认报废' }).click()
      await visibleMessageBox(page).getByRole('button', { name: '确认报废', exact: true }).click()
      await dialog.waitFor({ state: 'hidden' })
      expect((await getBag(platform.token, bagZ)).status).toBe('SCRAPPED')
      await expect(page.locator('.sems-station-section-title', { hasText: '维修报废记录' })).toBeVisible()
      await snap(page, testInfo, 'FT-04', 'maintenance-scrapped')

      // 3. 库存盘点：实盘 X（空闲）与 U（配送中）；盘亏为本站其余空闲袋，盘盈含 U
      await page.goto('/station/inventory')
      await scanCodes(page, [bagX, bagU])
      const response = page.waitForResponse(
        (res) => res.request().method() === 'POST' && res.url().includes('/api/v1/inventory-checks'),
        { timeout: 25_000 },
      )
      await page.locator('.sems-batch-scan__submit button:visible', { hasText: '提交盘点' }).first().click()
      await visibleMessageBox(page).getByRole('button', { name: '提交盘点', exact: true }).click()
      const body = await (await response).json()
      expect(body.code, `盘点接口码：${body.message}`).toBe(0)
      const extra = (body.data?.diff?.extra ?? []).map((item) => item.bagCode)
      expect(extra, '配送中的 U 应为盘盈').toContain(bagU)
      await expect(page.locator('.sems-inventory__result')).toBeVisible()
      await expect(page.locator('.sems-inventory__result')).toContainText(bagU)
      await snap(page, testInfo, 'FT-04', 'inventory-diff')

      // 盘点不产生状态转移：U 仍为配送中，X 仍为空闲
      expect((await getBag(platform.token, bagU)).status).toBe('DELIVERING')
      expect((await getBag(platform.token, bagX)).status).toBe('IDLE')

      const metrics = await scrollMetrics(page)
      expect(hasNoOverflow(metrics), `横向滚动：${JSON.stringify(metrics)}`).toBe(true)
      expect(errors, '页面 console 错误').toEqual([])
    } finally {
      await context.close()
    }
  })
})
