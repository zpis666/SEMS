// 契约冒烟 · 平台端（对应 ft-06 / ft-07）
// 用法（frontend/ 下）：node e2e/visual/contracts/platform.mjs
import { launch } from '../shoot.mjs'
import {
  borrow,
  checkNoOverflow,
  checkProblems,
  createAllocation,
  createBags,
  createRunner,
  dispatchAllocation,
  expectHidden,
  expectText,
  expectVisible,
  formItem,
  pickOption,
  saveDownload,
  sleep,
  stockIn,
  visibleDialog,
} from './kit.mjs'

const session = await launch({ role: 'PLATFORM_ADMIN', quiet: true })
const { open, store, base, broadcast } = session
const run = createRunner('契约冒烟 · 平台端')

const PLATFORM = 'mock.PLATFORM_ADMIN.1'

function parseCount(text) {
  const n = Number(String(text ?? '').replace(/[^\d.-]/g, ''))
  return Number.isFinite(n) ? n : 0
}

run.case('FT-06 批量建档下载 ZIP、新建调拨单、遗失确认禁用提示', async () => {
  const h = await open('/platform/bags', { token: PLATFORM })
  try {
    const { page, problems } = h
    // 1. 批量建档 → 结果 → 下载二维码 ZIP
    await page.getByRole('button', { name: '批量建档', exact: true }).click()
    const build = visibleDialog(page)
    await expectVisible(build, '批量建档对话框未打开')
    await pickOption(page, formItem(build, '所属站点').locator('.el-select').first(), '东区站')
    await formItem(build, '数量').locator('input').first().fill('3')
    await build.getByRole('button', { name: '开始建档', exact: true }).click()
    await expectText(build, '已建档 3 只', '批量建档结果未显示', 20_000)

    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 15_000 }),
      build.getByRole('button', { name: '下载二维码 ZIP', exact: true }).click(),
    ])
    const saved = await saveDownload(download)
    if (!/\.zip$/i.test(saved.name)) throw new Error(`下载文件名不是 zip：${saved.name}`)
    if (saved.size <= 0) throw new Error('下载的 ZIP 文件为空')
    await build.getByRole('button', { name: '关闭', exact: true }).click()
    await expectHidden(build, '批量建档对话框未关闭')

    // 2. 调拨建单（东区 → 西区，计划 2）
    await page.goto(`${base}/platform/allocations`, { waitUntil: 'domcontentloaded' })
    await page.getByRole('button', { name: '新建调拨单', exact: true }).click()
    const form = visibleDialog(page)
    await expectVisible(form, '新建调拨单对话框未打开')
    await pickOption(page, formItem(form, '源站').locator('.el-select').first(), '东区站')
    await pickOption(page, formItem(form, '目标站').locator('.el-select').first(), '西区站')
    await formItem(form, '计划数量').locator('input').first().fill('2')
    await form.getByRole('button', { name: '创建调拨单', exact: true }).click()
    await expectHidden(form, '创建调拨单对话框未关闭')
    await expectVisible(
      page
        .locator('tbody tr', { hasText: '已创建' })
        .filter({ hasText: '东区站' })
        .filter({ hasText: '西区站' })
        .first(),
      '新建的调拨单未出现在列表',
    )

    // 3. 在途遗失：本单已出库 1 只、未满 72 小时 → 可确认 0 只、提交按钮禁用
    const [shipBag] = createBags(store, { stationId: 1, count: 1 })
    stockIn(store, [shipBag])
    const shipping = createAllocation(store, 1, 2, 1)
    dispatchAllocation(store, shipping.id, [shipBag], false, 1)
    await page.reload({ waitUntil: 'domcontentloaded' })
    const transit = page.locator('tbody tr', { hasText: shipping.allocationNo }).first()
    await expectVisible(transit, '刷新后未看到在途调拨单', 20_000)
    await transit.getByRole('button', { name: '确认在途遗失', exact: true }).click()
    const lostDialog = visibleDialog(page)
    await expectVisible(lostDialog, '在途遗失对话框未打开')
    await expectText(lostDialog, '在途袋 1 只，可确认 0 只', '在途遗失弹窗计数不对')
    await expectText(lostDialog, '小时后可确认', '在途遗失弹窗缺少剩余时间提示')
    const submitZero = lostDialog.locator('.el-dialog__footer .el-button', { hasText: '提交 0 只' })
    await expectVisible(submitZero, '在途遗失弹窗缺少"提交 0 只"按钮')
    if (!(await submitZero.isDisabled())) throw new Error('"提交 0 只"按钮应禁用')
    await page.keyboard.press('Escape')
    await expectHidden(lostDialog, '在途遗失对话框未关闭')

    // 4. 确认遗失（在持订单）：取袋未满 14 天 → 按钮禁用，悬停显示剩余天数
    const [holdBag] = createBags(store, { stationId: 1, count: 1 })
    stockIn(store, [holdBag])
    const order = borrow(store, holdBag, { orderType: 'PICKUP' })
    await page.goto(`${base}/platform/orders`, { waitUntil: 'domcontentloaded' })
    await page.locator('.sems-filter .el-select').first().click()
    await page
      .locator('.el-select-dropdown:visible .el-select-dropdown__item', { hasText: '待启用' })
      .first()
      .click()
    await page.getByRole('button', { name: '查询', exact: true }).click()
    const holding = page.locator('tbody tr', { hasText: order.orderNo }).first()
    await expectVisible(holding, '待启用订单筛选结果未出现', 20_000)
    const lostButton = holding.getByRole('button', { name: '确认遗失', exact: true })
    await expectVisible(lostButton, '订单行缺少"确认遗失"按钮')
    if (!(await lostButton.isDisabled())) throw new Error('未满 14 天的订单"确认遗失"应禁用')
    await holding.locator('.sems-action-gate').hover()
    await expectVisible(page.locator('.el-popper:visible', { hasText: '天后可确认遗失' }).first(), '缺少剩余天数提示')
    await checkNoOverflow(page, '平台订单页')
    checkProblems(problems, 'FT-06 ')
  } finally {
    await h.close()
  }
})

run.case('FT-07 看板 4 张图渲染，用户取袋后"今日取袋数"10 秒内自动刷新', async () => {
  const [bagCode] = createBags(store, { stationId: 1, count: 1 })
  stockIn(store, [bagCode])

  const board = await open('/platform/dashboard', { token: PLATFORM })
  const user = await open('/m/scan', { vp: '390', token: 'mock.USER.7' })
  try {
    const { page, problems } = board
    await expectVisible(page.locator('.sems-stat-card', { hasText: '今日取袋数' }), '看板缺少"今日取袋数"KPI')
    await page.waitForFunction(() => document.querySelectorAll('.sems-stat-card__skeleton').length === 0, null, { timeout: 20_000 })
    const cards = page.locator('.sems-chart-card')
    const count = await cards.count()
    if (count !== 4) throw new Error(`看板应有 4 张图表卡，实际 ${count}`)
    for (let i = 0; i < 4; i += 1) {
      await expectVisible(cards.nth(i).locator('canvas').first(), `第 ${i + 1} 张图表未渲染`, 20_000)
    }
    const before = parseCount(
      await page.locator('.sems-stat-card', { hasText: '今日取袋数' }).locator('.sems-stat-card__value').innerText(),
    )

    // 另一页面：用户扫码取袋（手输袋码 → 取件 → 确认）
    const up = user.page
    await expectVisible(up.locator('.sems-scan'), '用户扫码页未渲染')
    const input = up.getByPlaceholder('无法扫码时，手动输入袋码')
    await input.fill(bagCode)
    await input.press('Enter')
    await expectVisible(up.locator('.sems-confirm .sems-bag-card'), '用户扫码确认卡未出现', 20_000)
    await up.locator('[data-testid="purpose-PICKUP"]').click()
    await up.getByRole('button', { name: '确认取袋', exact: true }).click()
    await expectVisible(up.locator('.sems-result-card.is-success'), '用户取袋结果卡未出现', 20_000)

    // 服务端推送看板变更（真实后端在业务变化后推送 DASHBOARD_CHANGED）
    broadcast('DASHBOARD_CHANGED')
    const deadline = Date.now() + 10_000
    let after = before
    while (Date.now() < deadline) {
      after = parseCount(
        await page.locator('.sems-stat-card', { hasText: '今日取袋数' }).locator('.sems-stat-card__value').innerText(),
      )
      if (after >= before + 1) break
      await sleep(300)
    }
    if (after < before + 1) throw new Error(`今日取袋数未在 10 秒内增加：${before} → ${after}`)
    await checkNoOverflow(page, '数据看板')
    checkProblems(problems, 'FT-07 看板 ')
    checkProblems(user.problems, 'FT-07 用户页 ')
  } finally {
    await board.close()
    await user.close()
  }
})

const failed = await run.run()
await session.close()
process.exit(failed ? 1 : 0)
