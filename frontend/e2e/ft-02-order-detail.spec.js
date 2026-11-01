// FT-02：订单详情 → 启用登记（取件、寄件）→ 申报归还（390×844）
// 造数：用户经接口取袋两只（PENDING_USE），页面完成后续全部操作。
import { expect, test } from '@playwright/test'
import { SEED } from './helpers/accounts.js'
import { borrow, createBags, freshUser, getOrder, listStations, seedSession, stationByCode, stockIn } from './helpers/api.js'
import { collectPageErrors, hasNoOverflow, newContextFor, scrollMetrics } from './helpers/session.js'
import { snap } from './helpers/shot.js'
import { pickOption, visibleMessageBox, waitOrderStatus } from './helpers/ui.js'

test.describe('FT-02 订单详情（390×844）', () => {
  test.skip(({ isMobile }) => !isMobile, '仅 390×844 项目执行')

  test('取件与寄件启用登记，取件申报归还', async ({ browser }, testInfo) => {
    const platform = await seedSession('platform')
    const eastAdmin = await seedSession('eastAdmin')
    const east = await stationByCode(platform.token, SEED.eastAdmin.stationCode)
    const stations = await listStations(platform.token)
    const west = stations.find((s) => s.stationCode === SEED.westAdmin.stationCode)
    expect(west, '西区站存在').toBeTruthy()

    const bags = await createBags(platform.token, east.id, 2)
    await stockIn(eastAdmin.token, bags)
    const user = await freshUser('FT02用户')
    const pickup = await borrow(user.token, bags[0], 'PICKUP')
    const send = await borrow(user.token, bags[1], 'SEND')

    const context = await newContextFor(browser, testInfo, { token: user.token })
    const page = await context.newPage()
    const errors = collectPageErrors(page)
    try {
      // 1. 取件：待启用 → 启用登记（取件码、件数）→ 使用中
      await page.goto(`/m/orders/${pickup.orderNo}`)
      await waitOrderStatus(page, 'PENDING_USE')
      await snap(page, testInfo, 'FT-02', 'pickup-pending')
      await page.getByPlaceholder('字母、数字或逗号，如 A12,B34').fill('A12,B34')
      await page.getByPlaceholder('1~10').fill('2')
      await page.getByRole('button', { name: '提交启用登记', exact: true }).click()
      await waitOrderStatus(page, 'IN_USE')
      await snap(page, testInfo, 'FT-02', 'pickup-in-use')

      // 2. 申报归还到西区站 → 回收在途
      await pickOption(page, page.locator('.sems-station-select .el-select__wrapper').first(), west.name)
      await page.getByRole('button', { name: '申报归还', exact: true }).click()
      await visibleMessageBox(page).getByRole('button', { name: '确认申报', exact: true }).click()
      await waitOrderStatus(page, 'RETURNING')
      await snap(page, testInfo, 'FT-02', 'pickup-returning')
      expect((await getOrder(user.token, pickup.orderNo)).status).toBe('RETURNING')

      // 3. 寄件：待启用 → 启用登记（快递、运单号、收件人，手机号入库前掩码）→ 使用中
      await page.goto(`/m/orders/${send.orderNo}`)
      await waitOrderStatus(page, 'PENDING_USE')
      const tracking = `SF${Date.now().toString().slice(-10)}`
      await pickOption(page, page.locator('.sems-start-form .el-select__wrapper').first(), '顺丰')
      await page.getByPlaceholder('8~30 位字母或数字').fill(tracking)
      await page.getByPlaceholder('1~20 个字符').fill('张三')
      await page.getByPlaceholder('11 位手机号，提交后只显示掩码').fill('13900001111')
      await page.getByRole('button', { name: '提交启用登记', exact: true }).click()
      await waitOrderStatus(page, 'IN_USE')
      const info = await page.locator('.sems-order-info').innerText()
      expect(info, '收件人手机号应显示掩码').toContain('139****1111')
      expect(info, '不应回显明文手机号').not.toContain('13900001111')
      await snap(page, testInfo, 'FT-02', 'send-in-use')
      expect((await getOrder(user.token, send.orderNo)).status).toBe('IN_USE')

      const metrics = await scrollMetrics(page)
      expect(hasNoOverflow(metrics), `横向滚动：${JSON.stringify(metrics)}`).toBe(true)
      expect(errors, '页面 console 错误').toEqual([])
    } finally {
      await context.close()
    }
  })
})
