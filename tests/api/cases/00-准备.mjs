// 00-准备：建立本轮共享环境（总是先于其它模块执行，记为用例以便证据可追溯）。
//  - 平台管理员 api-admin 登录（令牌全程复用，避免登录限流）
//  - 东区/西区站管、演示用户：初始口令态（首轮用 V2 初始口令，之后经平台"重置初始口令"再现初始态）
//  - 本轮新建站点 C（站管 + 库存，供 4011/2002/盘点等用例）与站点 D（停用，供 4009 用例）
import { SEED, seedInitialPassword } from '../lib/env.mjs'
import { getAccount, loadAccounts, saveAccount } from '../lib/accounts.mjs'
import { randomInt } from 'node:crypto'
import { completeInitialState, doLogin, expectOk, findStation, loginOrFail, makeIdleBags, maskPhone, send } from './_common.mjs'

const rand6 = () => String(randomInt(1_000_000)).padStart(6, '0')

// 东区/西区站管、演示用户的初始态：首轮用 V2 初始口令；已登记过（再次运行）则由平台重置为新的初始口令
async function seedAccount(ctx, platformToken, label, phone) {
  const registered = loadAccounts()[label]
  let initialPw
  if (!registered) {
    initialPw = seedInitialPassword()
    ctx.expectTrue('首轮：使用 V2 初始口令（SDS 9.2）', initialPw.length > 0)
  } else {
    const list = await send(ctx, 'GET', '/users', { token: platformToken, query: { phone, pageNum: 1, pageSize: 10 } })
    const u = list.data?.records?.find((x) => x.phone === phone || x.phone === maskPhone(phone))
    ctx.expectTrue('再次运行：平台可查到该账号', Boolean(u))
    const rs = await send(ctx, 'POST', `/users/${u.id}/password-reset`, { token: platformToken })
    expectOk(ctx, '再次运行：平台重置初始口令', rs)
    initialPw = rs.data.initialPassword
  }
  const acc = await completeInitialState(ctx, phone, initialPw, label)
  saveAccount(label, { phone, password: acc.password, role: acc.user.role })
  return acc
}

export default async function (t) {
  const { case: c, world } = t
  const ENDPOINTS_LOGIN = ['POST /api/v1/auth/login', 'GET /api/v1/auth/captcha']

  c('API-准备-01', '平台管理员 api-admin 登录（令牌全程复用）', async (ctx) => {
    const acc = getAccount('api-admin')
    const r = await doLogin(ctx, acc.phone, acc.password)
    expectOk(ctx, '登录', r)
    ctx.expect('角色为平台管理员', 'PLATFORM_ADMIN', r.data?.user?.role)
    ctx.expectTrue('返回令牌', typeof r.data?.token === 'string' && r.data.token.length > 20)
    world.platform = { token: r.data.token, id: r.data.user.id, phone: acc.phone }
  }, { endpoint: ENDPOINTS_LOGIN })

  c('API-准备-02', '查询种子站点 ST001 / ST002（均为启用）', async (ctx) => {
    const r = await send(ctx, 'GET', '/stations', { token: world.platform.token })
    expectOk(ctx, '站点列表', r)
    const east = r.data.find((s) => s.stationCode === 'ST001')
    const west = r.data.find((s) => s.stationCode === 'ST002')
    ctx.expectTrue('存在 ST001', Boolean(east))
    ctx.expectTrue('存在 ST002', Boolean(west))
    world.east = { id: east?.id, code: 'ST001', name: east?.name, status: east?.status }
    world.west = { id: west?.id, code: 'ST002', name: west?.name, status: west?.status }
    ctx.expect('ST001 启用', 'ENABLED', east?.status)
    ctx.expect('ST002 启用', 'ENABLED', west?.status)
  }, { endpoint: 'GET /api/v1/stations' })

  c('API-准备-03', '东区站管（种子账号，ST001）初始口令 → 1006 → 改密 → 正常', async (ctx) => {
    const acc = await seedAccount(ctx, world.platform.token, 'api-eastAdmin', SEED.eastAdmin)
    ctx.expect('角色为站管', 'STATION_ADMIN', acc.user.role)
    ctx.expect('绑定 ST001', world.east.id, acc.user.stationId)
    world.eastAdmin = acc
  }, { endpoint: ['POST /api/v1/auth/login', 'PUT /api/v1/users/me/password', 'GET /api/v1/bags', 'POST /api/v1/users/{id}/password-reset'] })

  c('API-准备-04', '西区站管（种子账号，ST002）初始口令 → 1006 → 改密 → 正常', async (ctx) => {
    const acc = await seedAccount(ctx, world.platform.token, 'api-westAdmin', SEED.westAdmin)
    ctx.expect('角色为站管', 'STATION_ADMIN', acc.user.role)
    ctx.expect('绑定 ST002', world.west.id, acc.user.stationId)
    world.westAdmin = acc
  }, { endpoint: ['POST /api/v1/auth/login', 'PUT /api/v1/users/me/password', 'GET /api/v1/bags', 'POST /api/v1/users/{id}/password-reset'] })

  c('API-准备-05', '演示用户（种子账号）初始口令 → 1006 → 改密 → 正常', async (ctx) => {
    const acc = await seedAccount(ctx, world.platform.token, 'api-demoUser', SEED.demoUser)
    ctx.expect('角色为用户', 'USER', acc.user.role)
    world.demo = acc
  }, { endpoint: ['POST /api/v1/auth/login', 'PUT /api/v1/users/me/password', 'GET /api/v1/bags', 'POST /api/v1/users/{id}/password-reset'] })

  c('API-准备-06', '新建本轮站点 C（启用）与站点 D（停用）', async (ctx) => {
    const sfx = rand6()
    const cCode = `AC${sfx}`
    const dCode = `AD${sfx}`
    const cr = await send(ctx, 'POST', '/stations', { token: world.platform.token, body: { stationCode: cCode, name: `api-站点C-${sfx}`, address: '接口测试地址C', openHours: '08:00-22:00', warnThreshold: 10 } })
    expectOk(ctx, '新建站点 C', cr)
    const dr = await send(ctx, 'POST', '/stations', { token: world.platform.token, body: { stationCode: dCode, name: `api-站点D-${sfx}`, address: '接口测试地址D', openHours: '08:00-22:00', warnThreshold: 5 } })
    expectOk(ctx, '新建站点 D', dr)
    const c2 = await findStation(ctx, world.platform.token, cCode)
    const d2 = await findStation(ctx, world.platform.token, dCode)
    ctx.expectTrue('站点 C 可查询', Boolean(c2))
    ctx.expectTrue('站点 D 可查询', Boolean(d2))
    world.stationC = { id: c2.id, code: cCode, name: c2.name }
    world.stationD = { id: d2.id, code: dCode, name: d2.name }
    const pr = await send(ctx, 'PUT', `/stations/${d2.id}/status`, { token: world.platform.token, body: { status: 'DISABLED' } })
    expectOk(ctx, '停用站点 D（无袋，前置满足）', pr)
  }, { endpoint: ['POST /api/v1/stations', 'GET /api/v1/stations', 'PUT /api/v1/stations/{id}/status'] })

  c('API-准备-07', '站点 C 站管：平台建档 → 初始口令 → 1006 → 改密 → 正常', async (ctx) => {
    const phone = `136${String(randomInt(10_000_000, 99_999_999))}`
    const cr = await send(ctx, 'POST', '/users', { token: world.platform.token, body: { phone, nickname: 'api-C站管', role: 'STATION_ADMIN', stationId: world.stationC.id } })
    expectOk(ctx, '创建站管', cr)
    const acc = await completeInitialState(ctx, phone, cr.data.initialPassword, 'api-C站管')
    ctx.expect('绑定站点 C', world.stationC.id, acc.user.stationId)
    world.stationC.admin = { token: acc.token, id: acc.id, phone }
  }, { endpoint: ['POST /api/v1/users', 'POST /api/v1/auth/login', 'PUT /api/v1/users/me/password'] })

  c('API-准备-08', '站点 C 建档 4 只（M）并由 C 站管入库，形成本轮 IDLE 基准', async (ctx) => {
    const codes = await makeIdleBags(ctx, world.platform, world.stationC.admin, world.stationC.id, 'M', 4)
    world.stationC.idle = codes
    const inv = await send(ctx, 'GET', `/stations/${world.stationC.id}/inventory`, { token: world.platform.token })
    expectOk(ctx, '站点 C 库存', inv)
    ctx.expect('站点 C 可用库存 = 4', 4, inv.data.available)
  }, { endpoint: ['POST /api/v1/bags/batch', 'POST /api/v1/bags/stock-in', 'GET /api/v1/stations/{id}/inventory'] })
}
