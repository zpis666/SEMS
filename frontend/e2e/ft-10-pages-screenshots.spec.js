// FT-10：24 个页面在 1440×900 与 390×844 下逐页截图；断言无横向滚动（scrollWidth ≤ clientWidth）且无 console error。
// 每个视口为一个 Playwright 项目，各执行一遍；截图入 文档/测试附件/{yyyy-MM-dd}/，文件名 FT-10-{视口}-PG-xx-{页面}.png。
// 角色上下文：anon（公共页，未登录）、user（用户端，含一只已取件订单供 PG-08）、east（东区站管）、platform（平台）。
import { expect, test } from '@playwright/test'
import { SEED } from './helpers/accounts.js'
import { borrow, createBags, freshUser, seedSession, stationByCode, stockIn } from './helpers/api.js'
import { collectPageErrors, hasNoOverflow, newContextFor, scrollMetrics } from './helpers/session.js'
import { snap } from './helpers/shot.js'

// 基线第 8 章 24 个页面；PG-04 同时覆盖 /403 与 404，本用例检查 /403
const PAGES = [
  { pg: 'PG-01', path: '/login', name: 'login', role: 'anon' },
  { pg: 'PG-02', path: '/register', name: 'register', role: 'anon' },
  { pg: 'PG-03', path: '/change-password', name: 'change-password', role: 'user' },
  { pg: 'PG-04', path: '/403', name: 'forbidden', role: 'anon' },
  { pg: 'PG-05', path: '/m/home', name: 'home', role: 'user' },
  { pg: 'PG-06', path: '/m/scan', name: 'scan', role: 'user' },
  { pg: 'PG-07', path: '/m/orders', name: 'orders', role: 'user' },
  { pg: 'PG-08', path: '/m/orders/:orderNo', name: 'order-detail', role: 'user' },
  { pg: 'PG-09', path: '/m/profile', name: 'profile', role: 'user' },
  { pg: 'PG-10', path: '/station/workbench', name: 'workbench', role: 'east' },
  { pg: 'PG-11', path: '/station/stock', name: 'stock', role: 'east' },
  { pg: 'PG-12', path: '/station/recycle', name: 'recycle', role: 'east' },
  { pg: 'PG-13', path: '/station/disinfect', name: 'disinfect', role: 'east' },
  { pg: 'PG-14', path: '/station/maintenance', name: 'maintenance', role: 'east' },
  { pg: 'PG-15', path: '/station/inventory', name: 'inventory', role: 'east' },
  { pg: 'PG-16', path: '/station/bags', name: 'bags', role: 'east' },
  { pg: 'PG-17', path: '/station/orders', name: 'orders', role: 'east' },
  { pg: 'PG-18', path: '/platform/dashboard', name: 'dashboard', role: 'platform' },
  { pg: 'PG-19', path: '/platform/users', name: 'users', role: 'platform' },
  { pg: 'PG-20', path: '/platform/stations', name: 'stations', role: 'platform' },
  { pg: 'PG-21', path: '/platform/bags', name: 'bags', role: 'platform' },
  { pg: 'PG-22', path: '/platform/orders', name: 'orders', role: 'platform' },
  { pg: 'PG-23', path: '/platform/allocations', name: 'allocations', role: 'platform' },
  { pg: 'PG-24', path: '/platform/audit-logs', name: 'audit-logs', role: 'platform' },
]

test.describe('FT-10 24 页双视口走查', () => {
  test('逐页截图、无横向滚动、无 console error', async ({ browser }, testInfo) => {
    test.setTimeout(900_000)
    const platform = await seedSession('platform')
    const eastAdmin = await seedSession('eastAdmin')
    const east = await stationByCode(platform.token, SEED.eastAdmin.stationCode)

    // 用户端数据：一只袋取件，供订单详情页（PG-08）使用
    const [bagCode] = await createBags(platform.token, east.id, 1)
    await stockIn(eastAdmin.token, [bagCode])
    const user = await freshUser('FT10用户')
    const order = await borrow(user.token, bagCode, 'PICKUP')

    // 每个角色一个上下文与一个页面；anon 不注入令牌
    const tokens = { anon: undefined, user: user.token, east: eastAdmin.token, platform: platform.token }
    const contexts = []
    const pages = {}
    const errors = {}
    const summary = []
    try {
      for (const role of Object.keys(tokens)) {
        const context = await newContextFor(browser, testInfo, { token: tokens[role] })
        contexts.push(context)
        pages[role] = await context.newPage()
        errors[role] = collectPageErrors(pages[role])
      }

      for (const item of PAGES) {
        const page = pages[item.role]
        const bucket = errors[item.role]
        bucket.length = 0

        const path = item.path.replace(':orderNo', order.orderNo)
        await page.goto(path, { waitUntil: 'domcontentloaded' })
        await page.waitForLoadState('load')
        await page.waitForLoadState('networkidle', { timeout: 8_000 }).catch(() => {})
        await page.waitForTimeout(800)

        const metrics = await scrollMetrics(page)
        const file = await snap(page, testInfo, 'FT-10', `${item.pg}-${item.name}`)
        const consoleErrors = [...bucket]
        summary.push({
          pg: item.pg,
          path: metrics.path,
          scrollWidth: metrics.scrollWidth,
          clientWidth: metrics.clientWidth,
          consoleErrors: consoleErrors.length,
          file,
        })

        expect.soft(hasNoOverflow(metrics), `${item.pg} ${metrics.path} 横向滚动 ${metrics.scrollWidth}>${metrics.clientWidth}`).toBe(true)
        expect.soft(consoleErrors, `${item.pg} ${metrics.path} console 错误`).toEqual([])
      }
      console.log(`FT10_SUMMARY ${testInfo.project.name} pages=${summary.length}`)
      expect(summary, '24 页全部访问').toHaveLength(24)
    } finally {
      for (const context of contexts) await context.close()
    }
  })
})
