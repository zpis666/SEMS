// FT-06：平台建档 → 下载二维码 ZIP；调拨建单；确认遗失（1440×900）
// 确认遗失的时限（C-04 取袋满 14 天、C-05 出库满 72 小时）无法在用例中造时间，只断言禁用与提示文案（报告中说明）。
import { mkdtempSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { SEED } from './helpers/accounts.js'
import {
  borrow,
  createBags,
  dispatchAllocation,
  freshUser,
  seedSession,
  stationByCode,
  stockIn,
  createAllocation,
} from './helpers/api.js'
import { collectPageErrors, hasNoOverflow, newContextFor, scrollMetrics } from './helpers/session.js'
import { snap } from './helpers/shot.js'
import { formItem, pickOption, visibleDialog } from './helpers/ui.js'

test.describe('FT-06 平台建档、调拨与确认遗失（1440×900）', () => {
  test.skip(({ isMobile }) => isMobile, '仅 1440×900 项目执行')

  test('建档下载 ZIP、新建调拨单、遗失确认禁用提示', async ({ browser }, testInfo) => {
    const platform = await seedSession('platform')
    const eastAdmin = await seedSession('eastAdmin')
    const east = await stationByCode(platform.token, SEED.eastAdmin.stationCode)
    const west = await stationByCode(platform.token, SEED.westAdmin.stationCode)

    const context = await newContextFor(browser, testInfo, { token: platform.token })
    const page = await context.newPage()
    const errors = collectPageErrors(page)
    try {
      // 1. 批量建档（T00）→ 结果页 → 下载二维码 ZIP
      await page.goto('/platform/bags')
      await page.getByRole('button', { name: '批量建档', exact: true }).click()
      const build = visibleDialog(page)
      await build.waitFor({ state: 'visible' })
      await pickOption(page, formItem(build, '所属站点').locator('.el-select').first(), east.name)
      await formItem(build, '数量').locator('input').first().fill('3')
      await build.getByRole('button', { name: '开始建档', exact: true }).click()
      await expect(build.getByText('已建档 3 只')).toBeVisible({ timeout: 20_000 })
      await snap(page, testInfo, 'FT-06', 'bag-batch-result')

      const [zipDownload] = await Promise.all([
        page.waitForEvent('download'),
        build.getByRole('button', { name: '下载二维码 ZIP', exact: true }).click(),
      ])
      const zipName = zipDownload.suggestedFilename()
      expect(zipName, '下载文件名').toMatch(/\.zip$/i)
      const zipPath = join(mkdtempSync(join(tmpdir(), 'sems-ft06-')), zipName)
      await zipDownload.saveAs(zipPath)
      expect(statSync(zipPath).size, 'ZIP 文件大小').toBeGreaterThan(0)
      await build.getByRole('button', { name: '关闭', exact: true }).click()
      await build.waitFor({ state: 'hidden' })

      // 2. 调拨建单（东区 → 西区，计划 2）
      await page.goto('/platform/allocations')
      await page.getByRole('button', { name: '新建调拨单', exact: true }).click()
      const form = visibleDialog(page)
      await form.waitFor({ state: 'visible' })
      await pickOption(page, formItem(form, '源站').locator('.el-select').first(), east.name)
      await pickOption(page, formItem(form, '目标站').locator('.el-select').first(), west.name)
      await formItem(form, '计划数量').locator('input').first().fill('2')
      await form.getByRole('button', { name: '创建调拨单', exact: true }).click()
      await form.waitFor({ state: 'hidden' })
      const created = page.locator('tbody tr', { hasText: '已创建' }).filter({ hasText: east.name }).filter({ hasText: west.name }).first()
      await expect(created).toBeVisible()
      await snap(page, testInfo, 'FT-06', 'allocation-created')

      // 3. 在途遗失：本单已出库 1 只，出库未满 72 小时 → 确认按钮禁用并提示剩余小时
      const [shipBag] = await createBags(platform.token, east.id, 1)
      await stockIn(eastAdmin.token, [shipBag])
      const shipping = await createAllocation(platform.token, east.id, west.id, 1)
      await dispatchAllocation(eastAdmin.token, shipping.id, [shipBag], false)
      await page.reload({ waitUntil: 'domcontentloaded' })
      const transit = page.locator('tbody tr', { hasText: shipping.allocationNo }).first()
      await transit.waitFor({ state: 'visible', timeout: 20_000 })
      await transit.getByRole('button', { name: '确认在途遗失', exact: true }).click()
      const lostDialog = visibleDialog(page)
      await lostDialog.waitFor({ state: 'visible' })
      await expect(lostDialog).toContainText('在途袋 1 只，可确认 0 只')
      await expect(lostDialog.getByText(/小时后可确认/)).toBeVisible()
      // 提交按钮文案为"提交 N 只"，无可确认袋时 N=0 且禁用
      await expect(lostDialog.locator('.el-dialog__footer .el-button', { hasText: '提交 0 只' })).toBeDisabled()
      await snap(page, testInfo, 'FT-06', 'in-transit-lost-gated')
      await page.keyboard.press('Escape')
      await lostDialog.waitFor({ state: 'hidden' })

      // 4. 确认遗失（在持订单）：取袋未满 14 天 → 按钮禁用，悬停显示剩余天数
      const user = await freshUser('FT06用户')
      const [holdBag] = await createBags(platform.token, east.id, 1)
      await stockIn(eastAdmin.token, [holdBag])
      const order = await borrow(user.token, holdBag, 'PICKUP')
      await page.goto('/platform/orders')
      await page.locator('.sems-filter .el-select').first().click()
      await page.locator('.el-select-dropdown:visible .el-select-dropdown__item', { hasText: '待启用' }).first().click()
      await page.getByRole('button', { name: '查询', exact: true }).click()
      const holding = page.locator('tbody tr', { hasText: order.orderNo }).first()
      await holding.waitFor({ state: 'visible', timeout: 20_000 })
      const lostButton = holding.getByRole('button', { name: '确认遗失', exact: true })
      await expect(lostButton).toBeDisabled()
      await holding.locator('.sems-action-gate').hover()
      await expect(page.locator('.el-popper:visible', { hasText: '天后可确认遗失' }).first()).toBeVisible()
      await snap(page, testInfo, 'FT-06', 'order-lost-gated')

      const metrics = await scrollMetrics(page)
      expect(hasNoOverflow(metrics), `横向滚动：${JSON.stringify(metrics)}`).toBe(true)
      expect(errors, '页面 console 错误').toEqual([])
    } finally {
      await context.close()
    }
  })
})
