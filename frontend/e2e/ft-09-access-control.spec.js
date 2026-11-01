// FT-09：越权与登录回跳（390×844）
// 1. USER 访问 /platform/dashboard → 403 页；2. 未登录访问 /station/recycle → 登录页（带 redirect），登录后回跳；
// 3. redirect=//evil.com 登录后回角色首页（开放重定向防护，SDS 10.2）。
import { expect, test } from '@playwright/test'
import { SEED, seedPassword } from './helpers/accounts.js'
import { freshUser } from './helpers/api.js'
import { captchaWatch, uiLogin } from './helpers/login.js'
import { collectPageErrors, hasNoOverflow, newContextFor, scrollMetrics } from './helpers/session.js'
import { snap } from './helpers/shot.js'

test.describe('FT-09 越权与登录回跳（390×844）', () => {
  test.skip(({ isMobile }) => !isMobile, '仅 390×844 项目执行')

  test('USER 访问平台路由得到 403 页', async ({ browser }, testInfo) => {
    const user = await freshUser('FT09用户')
    const context = await newContextFor(browser, testInfo, { token: user.token })
    const page = await context.newPage()
    const errors = collectPageErrors(page)
    try {
      await page.goto('/platform/dashboard')
      await expect(page).toHaveURL(/\/403$/)
      await expect(page.getByText('没有访问权限')).toBeVisible()
      await snap(page, testInfo, 'FT-09', 'forbidden-403')
      const metrics = await scrollMetrics(page)
      expect(hasNoOverflow(metrics), `横向滚动：${JSON.stringify(metrics)}`).toBe(true)
      expect(errors, '页面 console 错误').toEqual([])
    } finally {
      await context.close()
    }
  })

  test('未登录访问站点路由：登录后回跳原页面', async ({ browser }, testInfo) => {
    const context = await newContextFor(browser, testInfo)
    const page = await context.newPage()
    const errors = collectPageErrors(page)
    try {
      captchaWatch(page)
      await page.goto('/station/recycle')
      await expect(page).toHaveURL(/\/login\?redirect=/)
      expect(new URL(page.url()).searchParams.get('redirect')).toBe('/station/recycle')
      await snap(page, testInfo, 'FT-09', 'login-redirect-station')

      await uiLogin(page, { phone: SEED.eastAdmin.phone, password: seedPassword(SEED.eastAdmin.phone) })
      await expect(page).toHaveURL(/\/station\/recycle$/)
      await expect(page.locator('.sems-page-header__title')).toContainText('回收确认')
      const metrics = await scrollMetrics(page)
      expect(hasNoOverflow(metrics), `横向滚动：${JSON.stringify(metrics)}`).toBe(true)
      expect(errors, '页面 console 错误').toEqual([])
    } finally {
      await context.close()
    }
  })

  test('redirect=//evil.com 登录后回角色首页', async ({ browser }, testInfo) => {
    const context = await newContextFor(browser, testInfo)
    const page = await context.newPage()
    const errors = collectPageErrors(page)
    try {
      captchaWatch(page)
      await page.goto('/login?redirect=//evil.com')
      await uiLogin(page, { phone: SEED.eastAdmin.phone, password: seedPassword(SEED.eastAdmin.phone) })
      const landed = new URL(page.url())
      expect(landed.hostname, '不得跳到外部站点').not.toBe('evil.com')
      expect(landed.pathname, '回角色首页').toBe('/station/workbench')
      await snap(page, testInfo, 'FT-09', 'open-redirect-blocked')
      expect(errors, '页面 console 错误').toEqual([])
    } finally {
      await context.close()
    }
  })
})
