// 02-用户：本人资料与改密、平台用户管理（创建/改绑/启停/重置初始口令）、列表筛选与手机号掩码。
import { randomPassword, randomPhone, request } from '../lib/client.mjs'
import { doRegister, expectErr, expectOk, loginOrFail, maskPhone, newUser, send } from './_common.mjs'

export default async function (t) {
  const { case: c, world } = t
  const S = {}
  const P = () => world.platform.token

  c('API-用户-01', '本人信息（平台管理员）', async (ctx) => {
    const r = await send(ctx, 'GET', '/users/me', { token: P() })
    expectOk(ctx, '本人信息', r)
    ctx.expect('角色 PLATFORM_ADMIN', 'PLATFORM_ADMIN', r.data?.role)
    ctx.expect('id 与登录一致', world.platform.id, r.data?.id)
  }, { endpoint: 'GET /api/v1/users/me' })

  c('API-用户-02', '修改昵称（PUT /users/me）后可读回', async (ctx) => {
    S.u = await newUser(ctx, { nickname: '改名前' })
    const r = await send(ctx, 'PUT', '/users/me', { token: S.u.token, body: { nickname: '改名后' } })
    expectOk(ctx, '修改昵称', r)
    const me = await send(ctx, 'GET', '/users/me', { token: S.u.token })
    ctx.expect('昵称已更新', '改名后', me.data?.nickname)
  }, { endpoint: ['PUT /api/v1/users/me', 'GET /api/v1/users/me'] })

  c('API-用户-03', '修改昵称超长（21 字）→ 3001（400）', async (ctx) => {
    const r = await send(ctx, 'PUT', '/users/me', { token: S.u.token, body: { nickname: 'x'.repeat(21) } })
    expectErr(ctx, '昵称超长', r, 400, 3001)
  }, { endpoint: 'PUT /api/v1/users/me' })

  c('API-用户-04', '修改密码：旧密码错误 → 1002（401）', async (ctx) => {
    const r = await send(ctx, 'PUT', '/users/me/password', { token: S.u.token, body: { oldPassword: 'Wrong12345', newPassword: randomPassword() } })
    expectErr(ctx, '旧密码错误', r, 401, 1002)
  }, { endpoint: 'PUT /api/v1/users/me/password' })

  c('API-用户-05', '修改密码：新旧密码相同 → 3001（400）', async (ctx) => {
    const r = await send(ctx, 'PUT', '/users/me/password', { token: S.u.token, body: { oldPassword: S.u.password, newPassword: S.u.password } })
    expectErr(ctx, '新旧相同', r, 400, 3001)
  }, { endpoint: 'PUT /api/v1/users/me/password' })

  c('API-用户-06', '修改密码：新密码不合规（纯数字）→ 3001（400）', async (ctx) => {
    const r = await send(ctx, 'PUT', '/users/me/password', { token: S.u.token, body: { oldPassword: S.u.password, newPassword: '12345678' } })
    expectErr(ctx, '弱新密码', r, 400, 3001)
  }, { endpoint: 'PUT /api/v1/users/me/password' })

  c('API-用户-07', '修改密码成功：token_version+1，旧令牌 → 1001；新密码可登录', async (ctx) => {
    const next = randomPassword()
    const r = await send(ctx, 'PUT', '/users/me/password', { token: S.u.token, body: { oldPassword: S.u.password, newPassword: next } })
    expectOk(ctx, '改密', r)
    const old = await send(ctx, 'GET', '/users/me', { token: S.u.token })
    expectErr(ctx, '改密后旧令牌', old, 401, 1001)
    const again = await loginOrFail(ctx, S.u.phone, next)
    ctx.expect('新密码登录成功，mustChangePassword=false', false, again.user.mustChangePassword)
    S.u.password = next
    S.u.token = again.token
  }, { endpoint: ['PUT /api/v1/users/me/password', 'GET /api/v1/users/me', 'POST /api/v1/auth/login'] })

  c('API-用户-08', '用户列表：分页结构 records/total/pageNum/pageSize', async (ctx) => {
    const r = await send(ctx, 'GET', '/users', { token: P(), query: { pageNum: 1, pageSize: 10 } })
    expectOk(ctx, '用户列表', r)
    ctx.expectTrue('records 为数组', Array.isArray(r.data?.records))
    ctx.expect('pageNum=1', 1, r.data?.pageNum)
    ctx.expect('pageSize=10', 10, r.data?.pageSize)
    ctx.expectTrue('total ≥ 1', (r.data?.total ?? 0) >= 1)
  }, { endpoint: 'GET /api/v1/users' })

  c('API-用户-09', '用户列表：pageSize=101 → 3001（C-09 上限 100）', async (ctx) => {
    const r = await send(ctx, 'GET', '/users', { token: P(), query: { pageNum: 1, pageSize: 101 } })
    expectErr(ctx, 'pageSize 越界', r, 400, 3001)
  }, { endpoint: 'GET /api/v1/users' })

  c('API-用户-10', '用户列表筛选 role=USER：结果全部为 USER', async (ctx) => {
    const r = await send(ctx, 'GET', '/users', { token: P(), query: { role: 'USER', pageNum: 1, pageSize: 100 } })
    expectOk(ctx, '按角色筛选', r)
    ctx.expectTrue('至少一条', (r.data?.records?.length ?? 0) >= 1)
    ctx.expect('全部为 USER', true, (r.data?.records ?? []).every((x) => x.role === 'USER'))
  }, { endpoint: 'GET /api/v1/users' })

  c('API-用户-11', '用户列表筛选 status=DISABLED：新注册后禁用，结果含该号且手机号掩码', async (ctx) => {
    S.ud = { phone: randomPhone('136'), password: randomPassword() }
    const reg = await doRegister(ctx, { phone: S.ud.phone, password: S.ud.password, nickname: '待禁用' })
    expectOk(ctx, '注册待禁用用户', reg)
    const list0 = await send(ctx, 'GET', '/users', { token: P(), query: { phone: S.ud.phone, pageNum: 1, pageSize: 10 } })
    ctx.expect('按手机号筛选 total=1', 1, list0.data?.total)
    S.ud.id = list0.data?.records?.[0]?.id
    ctx.expect('列表手机号已掩码', maskPhone(S.ud.phone), list0.data?.records?.[0]?.phone)
    const st = await send(ctx, 'PUT', `/users/${S.ud.id}/status`, { token: P(), body: { status: 'DISABLED' } })
    expectOk(ctx, '禁用', st)
    const r = await send(ctx, 'GET', '/users', { token: P(), query: { status: 'DISABLED', pageNum: 1, pageSize: 100 } })
    expectOk(ctx, '按状态筛选', r)
    ctx.expect('全部为 DISABLED', true, (r.data?.records ?? []).every((x) => x.status === 'DISABLED'))
    ctx.expectTrue('包含待禁用用户', (r.data?.records ?? []).some((x) => x.id === S.ud.id))
  }, { endpoint: ['GET /api/v1/users', 'PUT /api/v1/users/{id}/status', 'POST /api/v1/auth/register'] })

  c('API-用户-12', '用户列表筛选 phone：精确命中，手机号掩码', async (ctx) => {
    const r = await send(ctx, 'GET', '/users', { token: P(), query: { phone: S.ud.phone, pageNum: 1, pageSize: 10 } })
    expectOk(ctx, '按手机号筛选', r)
    ctx.expect('仅一条', 1, r.data?.total)
    ctx.expect('掩码', maskPhone(S.ud.phone), r.data?.records?.[0]?.phone)
  }, { endpoint: 'GET /api/v1/users' })

  c('API-用户-13', '用户列表：站管令牌 → 2001（403）', async (ctx) => {
    const r = await send(ctx, 'GET', '/users', { token: world.eastAdmin.token, query: { pageNum: 1, pageSize: 10 } })
    expectErr(ctx, '站管访问用户列表', r, 403, 2001)
  }, { endpoint: 'GET /api/v1/users' })

  c('API-用户-14', '创建站管（绑定 ST002）：返回一次性初始口令，手机号掩码', async (ctx) => {
    S.created = { phone: randomPhone('136') }
    const r = await send(ctx, 'POST', '/users', { token: P(), body: { phone: S.created.phone, nickname: '平台建的站管', role: 'STATION_ADMIN', stationId: world.west.id } })
    expectOk(ctx, '创建', r)
    ctx.expect('返回手机号已掩码', maskPhone(S.created.phone), r.data?.phone)
    ctx.expectTrue('返回 initialPassword', typeof r.data?.initialPassword === 'string' && r.data.initialPassword.length >= 8)
  }, { endpoint: 'POST /api/v1/users' })

  c('API-用户-15', '创建用户：手机号已存在 → 3003（409）', async (ctx) => {
    const r = await send(ctx, 'POST', '/users', { token: P(), body: { phone: S.created.phone, nickname: '重复', role: 'STATION_ADMIN', stationId: world.west.id } })
    expectErr(ctx, '重复手机号', r, 409, 3003)
  }, { endpoint: 'POST /api/v1/users' })

  c('API-用户-15b', '创建用户：角色 USER → 3001（接口仅创建站管/平台管理员，基线 6）', async (ctx) => {
    const r = await send(ctx, 'POST', '/users', { token: P(), body: { phone: randomPhone('136'), nickname: '平台建普通用户', role: 'USER' } })
    expectErr(ctx, '创建普通用户', r, 400, 3001)
  }, { endpoint: 'POST /api/v1/users' })

  c('API-用户-16', '创建站管：未指定站点 → 3001（站管必须绑定站点）', async (ctx) => {
    const r = await send(ctx, 'POST', '/users', { token: P(), body: { phone: randomPhone('136'), nickname: '无站站管', role: 'STATION_ADMIN' } })
    expectErr(ctx, '站管缺站点', r, 400, 3001)
  }, { endpoint: 'POST /api/v1/users' })

  c('API-用户-17', '创建用户：站管令牌 → 2001（403）', async (ctx) => {
    const r = await send(ctx, 'POST', '/users', { token: world.eastAdmin.token, body: { phone: randomPhone('136'), nickname: '越权', role: 'USER' } })
    expectErr(ctx, '站管创建用户', r, 403, 2001)
  }, { endpoint: 'POST /api/v1/users' })

  c('API-用户-18', '修改用户（只改昵称）：token_version 不变，旧令牌仍有效', async (ctx) => {
    const u = await newUser(ctx, { nickname: '只改昵称' })
    const r = await send(ctx, 'PUT', `/users/${u.id}`, { token: P(), body: { nickname: '新昵称', role: 'USER' } })
    expectOk(ctx, '修改昵称', r)
    const me = await send(ctx, 'GET', '/users/me', { token: u.token })
    expectOk(ctx, '旧令牌仍可用', me)
    ctx.expect('昵称已变', '新昵称', me.data?.nickname)
  }, { endpoint: 'PUT /api/v1/users/{id}' })

  c('API-用户-19', '修改用户（改绑站点）→ token_version+1：站管旧令牌 → 1001', async (ctx) => {
    const phone = randomPhone('136')
    const cr = await send(ctx, 'POST', '/users', { token: P(), body: { phone, nickname: '改绑站管', role: 'STATION_ADMIN', stationId: world.west.id } })
    expectOk(ctx, '创建西区站管', cr)
    const lg = await loginOrFail(ctx, phone, cr.data.initialPassword)
    const put = await send(ctx, 'PUT', `/users/${cr.data.id}`, { token: P(), body: { nickname: '改绑站管', role: 'STATION_ADMIN', stationId: world.stationC.id } })
    expectOk(ctx, '改绑到站点 C', put)
    const old = await send(ctx, 'GET', '/users/me', { token: lg.token })
    expectErr(ctx, '改绑后旧令牌', old, 401, 1001)
  }, { endpoint: ['PUT /api/v1/users/{id}', 'POST /api/v1/users'] })

  c('API-用户-20', '修改用户：不存在 → 3002（404）', async (ctx) => {
    const r = await send(ctx, 'PUT', '/users/999999999', { token: P(), body: { nickname: 'x', role: 'USER' } })
    expectErr(ctx, '用户不存在', r, 404, 3002)
  }, { endpoint: 'PUT /api/v1/users/{id}' })

  c('API-用户-21', '启用/禁用：重新启用待禁用用户 → 列表显示 ENABLED', async (ctx) => {
    const r = await send(ctx, 'PUT', `/users/${S.ud.id}/status`, { token: P(), body: { status: 'ENABLED' } })
    expectOk(ctx, '启用', r)
    const list = await send(ctx, 'GET', '/users', { token: P(), query: { phone: S.ud.phone, pageNum: 1, pageSize: 10 } })
    ctx.expect('状态 ENABLED', 'ENABLED', list.data?.records?.[0]?.status)
  }, { endpoint: 'PUT /api/v1/users/{id}/status' })

  c('API-用户-22', '禁用自己 → 3001（不得禁用自己）', async (ctx) => {
    const r = await send(ctx, 'PUT', `/users/${world.platform.id}/status`, { token: P(), body: { status: 'DISABLED' } })
    expectErr(ctx, '禁用自己', r, 400, 3001)
  }, { endpoint: 'PUT /api/v1/users/{id}/status' })

  c('API-用户-23', '启停：状态值非法 → 3001（400）', async (ctx) => {
    const r = await send(ctx, 'PUT', `/users/${S.ud.id}/status`, { token: P(), body: { status: 'FROZEN' } })
    expectErr(ctx, '非法状态', r, 400, 3001)
  }, { endpoint: 'PUT /api/v1/users/{id}/status' })

  c('API-用户-24', '启停：用户不存在 → 3002（404）', async (ctx) => {
    const r = await send(ctx, 'PUT', '/users/999999999/status', { token: P(), body: { status: 'DISABLED' } })
    expectErr(ctx, '用户不存在', r, 404, 3002)
  }, { endpoint: 'PUT /api/v1/users/{id}/status' })

  c('API-用户-25', '重置初始口令：用户不存在 → 3002（404）', async (ctx) => {
    const r = await send(ctx, 'POST', '/users/999999999/password-reset', { token: P() })
    expectErr(ctx, '不存在', r, 404, 3002)
  }, { endpoint: 'POST /api/v1/users/{id}/password-reset' })

  c('API-用户-26', '重置初始口令：站管令牌 → 2001（403）', async (ctx) => {
    const r = await send(ctx, 'POST', `/users/${S.u.id}/password-reset`, { token: world.eastAdmin.token })
    expectErr(ctx, '站管重置', r, 403, 2001)
  }, { endpoint: 'POST /api/v1/users/{id}/password-reset' })

  c('API-用户-27', '重置初始口令成功：旧令牌失效；新初始口令登录后须改密（业务接口 1006，/users/me 放行）', async (ctx) => {
    const u = await newUser(ctx, { nickname: '待重置' })
    const rs = await send(ctx, 'POST', `/users/${u.id}/password-reset`, { token: P() })
    expectOk(ctx, '重置', rs)
    const old = await send(ctx, 'GET', '/users/me', { token: u.token })
    expectErr(ctx, '重置后旧令牌', old, 401, 1001)
    const lg = await loginOrFail(ctx, u.phone, rs.data.initialPassword)
    ctx.expect('mustChangePassword=true', true, lg.user.mustChangePassword)
    const gate = await send(ctx, 'GET', '/bags', { token: lg.token, query: { pageNum: 1, pageSize: 1 } })
    expectErr(ctx, '须先改密访问业务接口', gate, 403, 1006)
    const me = await send(ctx, 'GET', '/users/me', { token: lg.token })
    expectOk(ctx, '须先改密时 /users/me 放行', me)
    const next = randomPassword()
    const cp = await send(ctx, 'PUT', '/users/me/password', { token: lg.token, body: { oldPassword: rs.data.initialPassword, newPassword: next } })
    expectOk(ctx, '改密', cp)
    const after = await loginOrFail(ctx, u.phone, next)
    ctx.expect('改密后 mustChangePassword=false', false, after.user.mustChangePassword)
  }, { endpoint: ['POST /api/v1/users/{id}/password-reset', 'POST /api/v1/auth/login', 'GET /api/v1/bags', 'PUT /api/v1/users/me/password'] })
}
