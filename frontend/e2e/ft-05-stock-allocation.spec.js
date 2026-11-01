// FT-05：站点新袋入库、调拨出库（分两次，末次完成出库）与西区站核收（1440×900）
// 造数：平台建档两只袋（PENDING_IN）、建调拨单（东区 → 西区，计划 2）；入库、出库、核收全部在页面完成。
import { expect, test } from '@playwright/test'
import { SEED } from './helpers/accounts.js'
import { createAllocation, createBags, getBag, seedSession, stationByCode } from './helpers/api.js'
import { collectPageErrors, hasNoOverflow, newContextFor, scrollMetrics } from './helpers/session.js'
import { snap } from './helpers/shot.js'
import { pickOption, scanCodes, submitBatch } from './helpers/ui.js'

test.describe('FT-05 站点出入库与调拨（1440×900）', () => {
  test.skip(({ isMobile }) => isMobile, '仅 1440×900 项目执行')

  test('新袋入库、调拨出库与核收', async ({ browser }, testInfo) => {
    const platform = await seedSession('platform')
    const eastAdmin = await seedSession('eastAdmin')
    const westAdmin = await seedSession('westAdmin')
    const east = await stationByCode(platform.token, SEED.eastAdmin.stationCode)
    const west = await stationByCode(platform.token, SEED.westAdmin.stationCode)

    const bags = await createBags(platform.token, east.id, 2)
    const allocation = await createAllocation(platform.token, east.id, west.id, 2)

    const eastCtx = await newContextFor(browser, testInfo, { token: eastAdmin.token })
    const eastPage = await eastCtx.newPage()
    const eastErrors = collectPageErrors(eastPage)
    const westCtx = await newContextFor(browser, testInfo, { token: westAdmin.token })
    const westPage = await westCtx.newPage()
    const westErrors = collectPageErrors(westPage)
    try {
      // 1. 新袋入库（站管扫码，T01）
      await eastPage.goto('/station/stock?tab=stock-in')
      await scanCodes(eastPage, bags)
      const stocked = await submitBatch(eastPage, '提交入库', '/api/v1/bags/stock-in')
      expect(stocked, '入库逐袋结果').toMatchObject({ total: 2, success: 2, failed: 0 })
      await snap(eastPage, testInfo, 'FT-05', 'stock-in-result')
      expect((await getBag(platform.token, bags[0])).status).toBe('IDLE')

      // 2. 调拨出库：第一次出库 1 只，第二次勾选"完成出库"后提交（T14）
      await eastPage.goto('/station/stock?tab=dispatch')
      await pickOption(eastPage, eastPage.locator('.sems-dispatch__select').first(), allocation.allocationNo)
      await scanCodes(eastPage, [bags[0]])
      const first = await submitBatch(eastPage, '提交出库', `/allocations/${allocation.id}/dispatch`)
      expect(first.success, '第一次出库').toBe(1)
      await expect(eastPage.locator('.sems-station-section-title', { hasText: '已出库 1' }).first()).toBeVisible()
      await snap(eastPage, testInfo, 'FT-05', 'dispatch-first')

      await scanCodes(eastPage, [bags[1]])
      await eastPage.locator('.sems-dispatch .el-checkbox', { hasText: '本次提交后完成出库' }).click()
      const last = await submitBatch(eastPage, '提交并完成出库', `/allocations/${allocation.id}/dispatch`)
      expect(last.success, '完成出库').toBe(1)
      await snap(eastPage, testInfo, 'FT-05', 'dispatch-finished')
      expect((await getBag(platform.token, bags[0])).status).toBe('TRANSFERRING')

      // 3. 西区站核收（目标站，T15）
      await westPage.goto('/station/stock?tab=receive')
      await pickOption(westPage, westPage.locator('.sems-receive__select').first(), allocation.allocationNo)
      await scanCodes(westPage, bags)
      const received = await submitBatch(westPage, '提交核收', `/allocations/${allocation.id}/receive`)
      expect(received, '核收逐袋结果').toMatchObject({ total: 2, success: 2, failed: 0 })
      await snap(westPage, testInfo, 'FT-05', 'receive-result')
      for (const code of bags) {
        const bag = await getBag(platform.token, code)
        expect(bag.status, `${code} 核收后空闲`).toBe('IDLE')
        expect(bag.stationId, `${code} 归属西区站`).toBe(west.id)
      }

      const metrics = await scrollMetrics(westPage)
      expect(hasNoOverflow(metrics), `横向滚动：${JSON.stringify(metrics)}`).toBe(true)
      expect(eastErrors, '东区站 console 错误').toEqual([])
      expect(westErrors, '西区站 console 错误').toEqual([])
    } finally {
      await eastCtx.close()
      await westCtx.close()
    }
  })
})
