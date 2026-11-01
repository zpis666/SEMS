// FT-08：初始密码账号登录被强制进入改密页，访问其他路由仍被拦回（1440×900）
// 造数：平台经接口新建东区站站管（初始密码由创建接口一次性返回）；不动种子账号。
import { expect, test } from '@playwright/test'
import { SEED, randomPhone } from './helpers/accounts.js'
import { createStationAdmin, seedSession, stationByCode } from './helpers/api.js'
import { captchaWatch, uiLogin } from './helpers/login.js'
import { collectPageErrors, hasNoOverflow, newContextFor, scrollMetrics } from './helpers/session.js'
import { snap } from './helpers/shot.js'

test.describe('FT-08 首次登录强制改密（1440×900）', () => {
  test.skip(({ isMobile }) => isMobile, '仅 1440×900 项目执行')

  test('初始密码登录进入改密页，其他路由被拦回', async ({ browser }, testInfo) => {
    const platform = await seedSession('platform')
    const east = await stationByCode(platform.token, SEED.eastAdmin.stationCode)
    const phone = randomPhone('136')
    const created = await createStationAdmin(platform.token, { phone, nickname: 'FT08站管', stationId: east.id })
    expect(created.initialPassword, '创建接口返回初始密码').toBeTruthy()

    const context = await newContextFor(browser, testInfo)
    const page = await context.newPage()
    const errors = collectPageErrors(page)
    try {
      captchaWatch(page)
      await uiLogin(page, { phone, password: created.initialPassword, startUrl: '/login' })

      // 1. 登录后直接进入改密页（PG-03），提示须先修改初始密码
      await expect(page).toHaveURL(/\/change-password$/)
      await expect(page.getByText('请先设置新密码，完成后才能使用其他功能')).toBeVisible()
      await expect(page.getByPlaceholder('请输入当前密码')).toBeVisible()
      await snap(page, testInfo, 'FT-08', 'forced-change-password')

      // 2. 访问其他路由仍被拦回改密页（站点端、用户端、平台端各取一例）
      for (const path of ['/station/workbench', '/m/home', '/platform/dashboard']) {
        await page.goto(path)
        await expect(page, `访问 ${path} 应回到改密页`).toHaveURL(/\/change-password$/)
      }

      const metrics = await scrollMetrics(page)
      expect(hasNoOverflow(metrics), `横向滚动：${JSON.stringify(metrics)}`).toBe(true)
      expect(errors, '页面 console 错误').toEqual([])
    } finally {
      await context.close()
    }
  })
})
