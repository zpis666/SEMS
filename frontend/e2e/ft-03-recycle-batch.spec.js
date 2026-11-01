// FT-03：站点回收确认批量提交（含 1 只非法状态袋）→ 逐袋结果；"仅保留失败项"后清单只剩失败袋
// 视口：1440×900 与 390×844 各执行一次。
// 造数：三只袋入东区站库存；用户 A 取件并启用（IN_USE，T06 可回收）、用户 B 取件未启用（PENDING_USE，T07 可回收）、
// 袋 C 留在货架（IDLE，回收返回 4001）。
import { expect, test } from '@playwright/test'
import { SEED } from './helpers/accounts.js'
import { borrow, createBags, freshUser, getBag, seedSession, startPickup, stationByCode, stockIn } from './helpers/api.js'
import { collectPageErrors, hasNoOverflow, newContextFor, scrollMetrics } from './helpers/session.js'
import { snap } from './helpers/shot.js'
import { scanCodes, submitBatch } from './helpers/ui.js'

test.describe('FT-03 回收确认（1440×900 与 390×844）', () => {
  test('批量回收逐袋结果与仅保留失败项', async ({ browser }, testInfo) => {
    const platform = await seedSession('platform')
    const eastAdmin = await seedSession('eastAdmin')
    const east = await stationByCode(platform.token, SEED.eastAdmin.stationCode)
    const [bagA, bagB, bagC] = await createBags(platform.token, east.id, 3)
    await stockIn(eastAdmin.token, [bagA, bagB, bagC])

    const userA = await freshUser('FT03用户A')
    const orderA = await borrow(userA.token, bagA)
    await startPickup(userA.token, orderA.orderNo)
    const userB = await freshUser('FT03用户B')
    await borrow(userB.token, bagB)

    const context = await newContextFor(browser, testInfo, { token: eastAdmin.token })
    const page = await context.newPage()
    const errors = collectPageErrors(page)
    try {
      await page.goto('/station/recycle')
      await scanCodes(page, [bagA, bagB, bagC])
      await snap(page, testInfo, 'FT-03', 'recycle-list')

      const result = await submitBatch(page, '提交回收', '/api/v1/recycles')
      expect(result, '逐袋结果计数').toMatchObject({ total: 3, success: 2, failed: 1 })

      // 逐袋结果：非法状态袋标明中文原因，其余成功
      const failedRow = page.locator('.sems-batch-row-failed').first()
      await expect(failedRow).toContainText(bagC)
      await expect(failedRow).toContainText('不允许该操作')
      await expect(page.locator('.sems-batch-result__cell.is-danger strong')).toHaveText('1')
      await snap(page, testInfo, 'FT-03', 'recycle-result')

      // 仅保留失败项：清单只剩 C
      await page.getByRole('button', { name: /仅保留失败项/ }).click()
      await expect(page.locator('.sems-scan-list__item')).toHaveCount(1)
      await expect(page.locator('.sems-scan-list__item', { hasText: bagC })).toBeVisible()
      await snap(page, testInfo, 'FT-03', 'retained-failed')

      // 与后端一致：A 进入回收消毒中（T06），B 未使用回收回到空闲（T07），C 仍为空闲
      expect((await getBag(platform.token, bagA)).status).toBe('RECYCLING')
      expect((await getBag(platform.token, bagB)).status).toBe('IDLE')
      expect((await getBag(platform.token, bagC)).status).toBe('IDLE')

      const metrics = await scrollMetrics(page)
      expect(hasNoOverflow(metrics), `横向滚动：${JSON.stringify(metrics)}`).toBe(true)
      expect(errors, '页面 console 错误').toEqual([])
    } finally {
      await context.close()
    }
  })
})
