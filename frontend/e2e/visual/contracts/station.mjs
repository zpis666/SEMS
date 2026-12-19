// 契约冒烟 · 站点端（对应 ft-03 / ft-04 / ft-05）
// 用法（frontend/ 下）：node e2e/visual/contracts/station.mjs
import { launch } from '../shoot.mjs'
import {
  borrow,
  checkNoOverflow,
  checkProblems,
  createAllocation,
  createBags,
  createRunner,
  expectHidden,
  expectText,
  expectVisible,
  pickOption,
  recycle,
  scanCodes,
  startOrder,
  stockIn,
  submitBatch,
  visibleDialog,
  visibleMessageBox,
} from './kit.mjs'

const session = await launch({ role: 'STATION_ADMIN', quiet: true })
const { open, store, base } = session
const run = createRunner('契约冒烟 · 站点端')

const EAST = 'mock.STATION_ADMIN.2'
const WEST = 'mock.STATION_ADMIN.3'

run.case('FT-03 回收确认：逐袋结果与仅保留失败项', async () => {
  const [bagA, bagB, bagC] = createBags(store, { stationId: 1, count: 3 })
  stockIn(store, [bagA, bagB, bagC])
  const orderA = borrow(store, bagA, { orderType: 'PICKUP' })
  startOrder(store, orderA.orderNo)
  borrow(store, bagB, { orderType: 'PICKUP' })

  const h = await open('/station/recycle', { token: EAST })
  try {
    const { page, problems } = h
    await scanCodes(page, [bagA, bagB, bagC])
    const result = await submitBatch(page, '提交回收', '/api/v1/recycles')
    if (result.total !== 3 || result.success !== 2 || result.failed !== 1) {
      throw new Error(`逐袋结果计数不对：${JSON.stringify({ total: result.total, success: result.success, failed: result.failed })}`)
    }
    const failedRow = page.locator('.sems-batch-row-failed').first()
    await expectText(failedRow, bagC, '失败行未标出非法状态袋')
    await expectText(failedRow, '不允许该操作', '失败行缺少中文原因')
    const failedCount = (await page.locator('.sems-batch-result__cell.is-danger strong').innerText()).trim()
    if (failedCount !== '1') throw new Error(`失败计数应为 1，实际 ${failedCount}`)

    await page.getByRole('button', { name: /仅保留失败项/ }).click()
    await expectVisible(page.locator('.sems-scan-list__item', { hasText: bagC }), '仅保留失败项后清单缺少失败袋')
    await page.waitForFunction(() => document.querySelectorAll('.sems-scan-list__item').length === 1, null, { timeout: 5_000 })
    await checkNoOverflow(page, '回收确认页')
    checkProblems(problems, 'FT-03 ')
  } finally {
    await h.close()
  }
})

run.case('FT-04 消毒登记（含不合格）、维修报废、库存盘点差异', async () => {
  const [bagX, bagY, bagZ, bagU] = createBags(store, { stationId: 1, count: 4 })
  stockIn(store, [bagX, bagY, bagZ, bagU])
  for (const code of [bagX, bagY]) {
    const order = borrow(store, code, { orderType: 'PICKUP' })
    startOrder(store, order.orderNo)
  }
  borrow(store, bagU, { orderType: 'PICKUP' })
  recycle(store, [bagX, bagY], { stationId: 1 })

  const h = await open('/station/disinfect', { token: EAST })
  try {
    const { page, problems } = h
    // 1. 消毒登记：紫外线，X 合格、Y 不合格（须填缺陷说明）
    await page.locator('.sems-disinfect__method', { hasText: '紫外线' }).first().click()
    await scanCodes(page, [bagX, bagY])
    const failItem = page.locator('.sems-scan-list__item', { hasText: bagY }).first()
    await failItem.getByText('不合格', { exact: true }).click()
    await failItem.getByPlaceholder('缺陷说明（必填）').fill('外壳破损（契约）')
    const disinfected = await submitBatch(page, '提交消毒', '/api/v1/disinfections')
    if (disinfected.total !== 2 || disinfected.success !== 2) {
      throw new Error(`消毒逐袋结果不对：${JSON.stringify({ total: disinfected.total, success: disinfected.success })}`)
    }
    await expectVisible(page.locator('.sems-batch-result'), '消毒批量结果未出现')

    // 2. 维修报废：Z 报修（空闲 → 维修中），再报废（维修中 → 报废）
    await page.goto(`${base}/station/maintenance`, { waitUntil: 'domcontentloaded' })
    await page.getByRole('button', { name: '报修', exact: true }).click()
    let dialog = visibleDialog(page)
    await expectVisible(dialog, '报修对话框未打开')
    await dialog.getByPlaceholder('扫码或输入袋码').fill(bagZ)
    await dialog.getByPlaceholder('扫码或输入袋码').press('Tab')
    await dialog.locator('textarea').first().fill('外壳破损（契约报修）')
    await dialog.locator('.el-dialog__footer .el-button', { hasText: '确认报修' }).click()
    await expectHidden(dialog, '报修对话框未关闭')

    await page.getByRole('button', { name: '报废', exact: true }).click()
    dialog = visibleDialog(page)
    await expectVisible(dialog, '报废对话框未打开')
    await dialog.getByPlaceholder('扫码或输入袋码').fill(bagZ)
    await dialog.getByPlaceholder('扫码或输入袋码').press('Tab')
    await dialog.locator('textarea').first().fill('复用后报废（契约）')
    await dialog.locator('.el-dialog__footer .el-button', { hasText: '确认报废' }).click()
    await visibleMessageBox(page).getByRole('button', { name: '确认报废', exact: true }).click()
    await expectHidden(dialog, '报废对话框未关闭')
    await expectVisible(page.locator('.sems-station-section-title', { hasText: '维修报废记录' }), '维修报废记录标题缺失')

    // 3. 库存盘点：实盘 X（空闲）与 U（配送中，盘盈）
    await page.goto(`${base}/station/inventory`, { waitUntil: 'domcontentloaded' })
    await scanCodes(page, [bagX, bagU])
    const responsePromise = page.waitForResponse(
      (res) => res.request().method() === 'POST' && res.url().includes('/api/v1/inventory-checks'),
      { timeout: 25_000 },
    )
    await page.locator('.sems-batch-scan__submit button:visible', { hasText: '提交盘点' }).first().click()
    await visibleMessageBox(page).getByRole('button', { name: '提交盘点', exact: true }).click()
    const response = await responsePromise
    const body = await response.json()
    if (body.code !== 0) throw new Error(`盘点接口返回 ${body.code}：${body.message}`)
    const extra = (body.data?.diff?.extra ?? []).map((item) => item.bagCode)
    if (!extra.includes(bagU)) throw new Error(`配送中的 ${bagU} 应为盘盈：${JSON.stringify(extra)}`)
    await expectVisible(page.locator('.sems-inventory__result'), '盘点结果未出现')
    await expectText(page.locator('.sems-inventory__result'), bagU, '盘点结果未列出盘盈袋')
    await checkNoOverflow(page, '库存盘点页')
    checkProblems(problems, 'FT-04 ')
  } finally {
    await h.close()
  }
})

run.case('FT-05 新袋入库、调拨出库（两次）与西区站核收', async () => {
  const [bag1, bag2] = createBags(store, { stationId: 1, count: 2 })
  const allocation = createAllocation(store, 1, 2, 2)

  const east = await open('/station/stock?tab=stock-in', { token: EAST })
  try {
    const { page, problems } = east
    // 1. 新袋入库（T01）
    await scanCodes(page, [bag1, bag2])
    const stocked = await submitBatch(page, '提交入库', '/api/v1/bags/stock-in')
    if (stocked.total !== 2 || stocked.success !== 2 || stocked.failed !== 0) {
      throw new Error(`入库逐袋结果不对：${JSON.stringify({ total: stocked.total, success: stocked.success })}`)
    }

    // 2. 调拨出库：第一次出库 1 只，第二次勾选"完成出库"后提交（T14）
    await page.goto(`${base}/station/stock?tab=dispatch`, { waitUntil: 'domcontentloaded' })
    await pickOption(page, page.locator('.sems-dispatch__select').first(), allocation.allocationNo)
    await scanCodes(page, [bag1])
    const first = await submitBatch(page, '提交出库', `/allocations/${allocation.id}/dispatch`)
    if (first.success !== 1) throw new Error(`第一次出库成功数应为 1，实际 ${first.success}`)
    await expectVisible(page.locator('.sems-station-section-title', { hasText: '已出库 1' }), '未显示已出库 1 的进度')

    await scanCodes(page, [bag2])
    await page.locator('.sems-dispatch .el-checkbox', { hasText: '本次提交后完成出库' }).click()
    const last = await submitBatch(page, '提交并完成出库', `/allocations/${allocation.id}/dispatch`)
    if (last.success !== 1) throw new Error(`完成出库成功数应为 1，实际 ${last.success}`)
    await checkNoOverflow(page, '出入库页')
    checkProblems(problems, 'FT-05 东区站 ')
  } finally {
    await east.close()
  }

  // 3. 西区站核收（目标站，T15）
  const west = await open('/station/stock?tab=receive', { token: WEST })
  try {
    const { page, problems } = west
    await pickOption(page, page.locator('.sems-receive__select').first(), allocation.allocationNo)
    await scanCodes(page, [bag1, bag2])
    const received = await submitBatch(page, '提交核收', `/allocations/${allocation.id}/receive`)
    if (received.total !== 2 || received.success !== 2 || received.failed !== 0) {
      throw new Error(`核收逐袋结果不对：${JSON.stringify({ total: received.total, success: received.success })}`)
    }
    // 核收后两袋归西区站且空闲
    for (const code of [bag1, bag2]) {
      const bag = store.world.bags.find((b) => b.bagCode === code)
      if (!bag || bag.status !== 'IDLE' || bag.stationId !== 2) {
        throw new Error(`${code} 核收后应空闲且归属西区站，实际 ${bag?.status}/${bag?.stationId}`)
      }
    }
    await checkNoOverflow(page, '核收页')
    checkProblems(problems, 'FT-05 西区站 ')
  } finally {
    await west.close()
  }
})


const failed = await run.run()
await session.close()
process.exit(failed ? 1 : 0)
