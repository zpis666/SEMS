// 契约冒烟 · 公共页与用户端（对应 ft-01 / ft-02 / ft-08 / ft-09，以及 ft-07 的用户取袋步骤）
// 用法（frontend/ 下）：node e2e/visual/contracts/user.mjs
import { launch } from '../shoot.mjs'
import {
  borrow,
  checkNoOverflow,
  checkProblems,
  createBags,
  createRunner,
  expectText,
  expectUrl,
  expectVisible,
  loginViaUi,
  pickOption,
  stockIn,
  visibleMessageBox,
  waitOrderStatus,
} from './kit.mjs'

const session = await launch({ role: 'USER', quiet: true })
const { open, store, base } = session
const run = createRunner('契约冒烟 · 用户端')

const USER = 'mock.USER.7'

run.case('FT-01 扫码回跳登录 → 取袋 → 结果卡 → 我的订单', async () => {
  const [bag] = createBags(store, { stationId: 1, count: 1 })
  stockIn(store, [bag])
  const h = await open(`/m/bag/${bag}`, { vp: '390', token: false })
  try {
    const { page, problems } = h
    await expectUrl(page, /\/login\?redirect=/, '未登录访问袋码落地页应跳登录页')
    const redirect = new URL(page.url()).searchParams.get('redirect')
    if (redirect !== `/m/bag/${bag}`) throw new Error(`redirect 参数不对：${redirect}`)

    await loginViaUi(page, { phone: '13900000001', password: 'Sems@1234' })
    await expectUrl(page, new RegExp(`/m/bag/${bag}$`), '登录后未回跳袋码落地页')
    await expectVisible(page.locator('.sems-confirm .sems-bag-card'), '确认区未出现袋卡')
    await expectText(page.locator('.sems-confirm .sems-bag-card'), bag, '袋卡未显示袋码')

    await page.locator('[data-testid="purpose-PICKUP"]').click()
    await page.getByRole('button', { name: '确认取袋', exact: true }).click()
    await expectVisible(page.locator('.sems-result-card.is-success'), '取袋结果卡未出现', 20_000)
    const orderNo = (await page.locator('.sems-result__order .sems-code').first().innerText()).trim()
    if (!orderNo) throw new Error('结果卡未显示订单号')

    await page.goto(`${base}/m/orders`, { waitUntil: 'domcontentloaded' })
    await expectText(page.locator('.sems-orders__tab.is-active'), '待启用', '订单默认页签应为待启用')
    await expectVisible(page.locator('.sems-order-card', { hasText: orderNo }), '我的订单未出现刚取的订单')
    await checkNoOverflow(page, '我的订单页')
    checkProblems(problems, 'FT-01 ')
  } finally {
    await h.close()
  }
})

run.case('SCAN /m/scan 手输袋码 → 取件 → 结果卡', async () => {
  const [bag] = createBags(store, { stationId: 1, count: 1 })
  stockIn(store, [bag])
  const h = await open('/m/scan', { vp: '390', token: USER })
  try {
    const { page, problems } = h
    await expectVisible(page.locator('.sems-scan'), '扫码页未渲染')
    const input = page.getByPlaceholder('无法扫码时，手动输入袋码')
    await input.fill(bag)
    await input.press('Enter')
    await expectVisible(page.locator('.sems-confirm .sems-bag-card'), '确认区未出现袋卡', 20_000)
    await page.locator('[data-testid="purpose-PICKUP"]').click()
    await page.getByRole('button', { name: '确认取袋', exact: true }).click()
    await expectVisible(page.locator('.sems-result-card.is-success'), '取袋结果卡未出现', 20_000)
    await checkNoOverflow(page, '扫码页')
    checkProblems(problems, 'SCAN ')
  } finally {
    await h.close()
  }
})

run.case('FT-02 订单详情：启用登记、申报归还、寄件手机号掩码', async () => {
  const [pickupBag, sendBag] = createBags(store, { stationId: 1, count: 2 })
  stockIn(store, [pickupBag, sendBag])
  const pickup = borrow(store, pickupBag, { orderType: 'PICKUP' })
  const send = borrow(store, sendBag, { orderType: 'SEND' })
  const h = await open(`/m/orders/${pickup.orderNo}`, { vp: '390', token: USER })
  try {
    const { page, problems } = h
    await waitOrderStatus(page, 'PENDING_USE')
    await page.getByPlaceholder('字母、数字或逗号，如 A12,B34').fill('A12,B34')
    await page.getByPlaceholder('1~10').fill('2')
    await page.getByRole('button', { name: '提交启用登记', exact: true }).click()
    await waitOrderStatus(page, 'IN_USE')

    await pickOption(page, page.locator('.sems-station-select .el-select__wrapper').first(), '西区站')
    await page.getByRole('button', { name: '申报归还', exact: true }).click()
    await visibleMessageBox(page).getByRole('button', { name: '确认申报', exact: true }).click()
    await waitOrderStatus(page, 'RETURNING')

    await page.goto(`${base}/m/orders/${send.orderNo}`, { waitUntil: 'domcontentloaded' })
    await waitOrderStatus(page, 'PENDING_USE')
    await pickOption(page, page.locator('.sems-start-form .el-select__wrapper').first(), '顺丰')
    await page.getByPlaceholder('8~30 位字母或数字').fill('SF1234567890')
    await page.getByPlaceholder('1~20 个字符').fill('张三')
    await page.getByPlaceholder('11 位手机号，提交后只显示掩码').fill('13900001111')
    await page.getByRole('button', { name: '提交启用登记', exact: true }).click()
    await waitOrderStatus(page, 'IN_USE')
    const info = await page.locator('.sems-order-info').innerText()
    if (!info.includes('139****1111')) throw new Error(`订单信息未显示掩码手机号：${info.replace(/\s+/g, ' ').slice(0, 160)}`)
    if (info.includes('13900001111')) throw new Error('订单信息回显了明文手机号')
    await checkNoOverflow(page, '订单详情页')
    checkProblems(problems, 'FT-02 ')
  } finally {
    await h.close()
  }
})

run.case('FT-08 初始密码登录强制改密，访问其他路由被拦回', async () => {
  const phone = '13600001234'
  const created = store.handle('POST', '/users', new URLSearchParams(), {
    phone,
    nickname: '契约站管',
    role: 'STATION_ADMIN',
    stationId: 1,
  })
  if (created.body.code !== 0) throw new Error(`创建站管失败：${created.body.message}`)
  const h = await open('/login', { vp: '1440', token: false })
  try {
    const { page, problems } = h
    await loginViaUi(page, { phone, password: 'Sems@2026' })
    await expectUrl(page, /\/change-password$/, '初始密码登录后应直接进入改密页')
    await expectVisible(page.getByText('请先设置新密码，完成后才能使用其他功能'), '缺少强制改密提示', 10_000)
    await expectVisible(page.getByPlaceholder('请输入当前密码'), '缺少当前密码输入框')
    for (const path of ['/station/workbench', '/m/home', '/platform/dashboard']) {
      await page.goto(`${base}${path}`, { waitUntil: 'domcontentloaded' })
      await expectUrl(page, /\/change-password$/, `访问 ${path} 应被拦回改密页`, 10_000)
    }
    checkProblems(problems, 'FT-08 ')
  } finally {
    await h.close()
  }
})

run.case('FT-09 USER 访问平台路由 → 403 页', async () => {
  const h = await open('/platform/dashboard', { vp: '390', token: 'mock.USER.7' })
  try {
    const { page, problems } = h
    await expectUrl(page, /\/403$/, '越权访问应到 403 页')
    await expectText(page.locator('body'), '没有访问权限', '403 页缺少提示文案')
    await checkNoOverflow(page, '403 页')
    checkProblems(problems, 'FT-09 403 ')
  } finally {
    await h.close()
  }
})

run.case('FT-09 未登录访问站点路由：登录后回跳原页面', async () => {
  const h = await open('/station/recycle', { vp: '390', token: false })
  try {
    const { page, problems } = h
    await expectUrl(page, /\/login\?redirect=/, '未登录访问站点路由应跳登录页')
    const redirect = new URL(page.url()).searchParams.get('redirect')
    if (redirect !== '/station/recycle') throw new Error(`redirect 参数不对：${redirect}`)
    await loginViaUi(page, { phone: '13800000001', password: 'Sems@1234' })
    await expectUrl(page, /\/station\/recycle$/, '登录后未回跳原页面')
    await expectText(page.locator('.sems-page-header__title'), '回收确认', '回收确认页标题缺失')
    await checkNoOverflow(page, '回收确认页')
    checkProblems(problems, 'FT-09 回跳 ')
  } finally {
    await h.close()
  }
})

run.case('FT-09 redirect=//evil.com 登录后回角色首页', async () => {
  const h = await open('/login?redirect=//evil.com', { vp: '390', token: false })
  try {
    const { page, problems } = h
    await loginViaUi(page, { phone: '13800000001', password: 'Sems@1234' })
    const landed = new URL(page.url())
    if (landed.hostname === 'evil.com') throw new Error('被开放重定向带到了外部站点')
    if (landed.pathname !== '/station/workbench') throw new Error(`未回到角色首页：${landed.pathname}`)
    checkProblems(problems, 'FT-09 开放重定向 ')
  } finally {
    await h.close()
  }
})

const failed = await run.run()
await session.close()
process.exit(failed ? 1 : 0)
