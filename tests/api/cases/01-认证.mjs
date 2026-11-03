// 01-认证：验证码、注册、登录、登出；令牌篡改/无签名；禁用账号的 1005 判定顺序。
import { randomPassword, randomPhone } from '../lib/client.mjs'
import { doLogin, doRegister, expectErr, expectOk, freshCaptcha, newUser, send } from './_common.mjs'

const b64url = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
const tamper = (token) => {
  const p = token.split('.')
  const last = p[2].slice(-1)
  return `${p[0]}.${p[1]}.${p[2].slice(0, -1)}${last === 'A' ? 'B' : 'A'}`
}

export default async function (t) {
  const { case: c, world } = t
  const S = {}
  world.notCovered ??= []
  world.notCovered.push({
    code: '1001（过期）',
    reason: '过期令牌需持有 SEMS_JWT_SECRET 或等待 2 小时签发，接口回归不做此夹具；已覆盖签名篡改、alg=none、非法格式、登出黑名单、token_version 失效。',
  })

  c('API-认证-01', '图形验证码：返回 captchaId 与图片', async (ctx) => {
    const r = await send(ctx, 'GET', '/auth/captcha')
    expectOk(ctx, '获取验证码', r)
    ctx.expectTrue('captchaId 非空', typeof r.data?.captchaId === 'string' && r.data.captchaId.length > 0)
    ctx.expectTrue('imageBase64 非空', typeof r.data?.imageBase64 === 'string' && r.data.imageBase64.length > 100)
  }, { endpoint: 'GET /api/v1/auth/captcha' })

  c('API-认证-02', '注册（得到 USER）成功', async (ctx) => {
    S.phone = randomPhone('136')
    S.password = randomPassword()
    const r = await doRegister(ctx, { phone: S.phone, password: S.password, nickname: '注册用户甲' })
    expectOk(ctx, '注册', r)
  }, { endpoint: 'POST /api/v1/auth/register' })

  c('API-认证-03', '注册：手机号已注册 → 3003（409）', async (ctx) => {
    const r = await doRegister(ctx, { phone: S.phone, password: randomPassword(), nickname: '重复' })
    expectErr(ctx, '重复注册', r, 409, 3003)
  }, { endpoint: 'POST /api/v1/auth/register' })

  c('API-认证-04', '注册：手机号格式不合法 → 3001（400）', async (ctx) => {
    const r = await doRegister(ctx, { phone: '12345678901', password: randomPassword(), nickname: '格式错' })
    expectErr(ctx, '非法手机号', r, 400, 3001)
  }, { endpoint: 'POST /api/v1/auth/register' })

  c('API-认证-05', '注册：密码不合规（仅字母）→ 3001（C-18）', async (ctx) => {
    const r = await doRegister(ctx, { phone: randomPhone('136'), password: 'abcdefghij', nickname: '弱密码' })
    expectErr(ctx, '弱密码', r, 400, 3001)
  }, { endpoint: 'POST /api/v1/auth/register' })

  c('API-认证-06', '注册：验证码错误 → 1004（400）', async (ctx) => {
    const cap = await freshCaptcha(ctx)
    const r = await doRegister(ctx, { phone: randomPhone('136'), password: randomPassword(), nickname: '错验证码', captcha: { captchaId: cap.captchaId, captchaCode: 'ZZZZZZ' } })
    expectErr(ctx, '错误验证码', r, 400, 1004)
  }, { endpoint: 'POST /api/v1/auth/register' })

  c('API-认证-07', '登录成功：令牌、expiresIn=7200（C-17）、用户信息', async (ctx) => {
    const r = await doLogin(ctx, S.phone, S.password)
    expectOk(ctx, '登录', r)
    ctx.expect('expiresIn = 7200 秒', 7200, r.data?.expiresIn)
    ctx.expect('角色 USER', 'USER', r.data?.user?.role)
    ctx.expect('mustChangePassword = false', false, r.data?.user?.mustChangePassword)
    S.token = r.data.token
    S.userId = r.data.user.id
  }, { endpoint: 'POST /api/v1/auth/login' })

  c('API-认证-08', '登录：密码错误 → 1002（401）', async (ctx) => {
    const r = await doLogin(ctx, S.phone, 'Wrong12345')
    expectErr(ctx, '错误密码', r, 401, 1002)
  }, { endpoint: 'POST /api/v1/auth/login' })

  c('API-认证-09', '登录：手机号未注册 → 1002（401，与密码错误同码，防枚举）', async (ctx) => {
    const r = await doLogin(ctx, randomPhone('136'), 'Wrong12345')
    expectErr(ctx, '未注册手机号', r, 401, 1002)
  }, { endpoint: 'POST /api/v1/auth/login' })

  c('API-认证-10', '登录：验证码错误 → 1004（400），不计入账号失败次数', async (ctx) => {
    const r = await doLogin(ctx, S.phone, S.password, { wrongCaptcha: true })
    expectErr(ctx, '错误验证码登录', r, 400, 1004)
  }, { endpoint: 'POST /api/v1/auth/login' })

  c('API-认证-11', '受保护接口无令牌 → 1001（401）', async (ctx) => {
    const r = await send(ctx, 'GET', '/users/me')
    expectErr(ctx, '无 Authorization', r, 401, 1001)
  }, { endpoint: 'GET /api/v1/users/me' })

  c('API-认证-12', '令牌签名被篡改 → 1001（401）', async (ctx) => {
    const r = await send(ctx, 'GET', '/users/me', { token: tamper(S.token) })
    expectErr(ctx, '签名篡改', r, 401, 1001)
  }, { endpoint: 'GET /api/v1/users/me' })

  c('API-认证-13', 'alg=none 无签名令牌 → 1001（401）（HS256 固定）', async (ctx) => {
    const [, payload] = S.token.split('.')
    const r = await send(ctx, 'GET', '/users/me', { token: `${b64url({ alg: 'none', typ: 'JWT' })}.${payload}.` })
    expectErr(ctx, 'alg=none', r, 401, 1001)
  }, { endpoint: 'GET /api/v1/users/me' })

  c('API-认证-14', '令牌格式非法（非 JWT 三段）→ 1001（401）', async (ctx) => {
    const r = await send(ctx, 'GET', '/users/me', { token: 'not-a-jwt' })
    expectErr(ctx, '非法格式', r, 401, 1001)
  }, { endpoint: 'GET /api/v1/users/me' })

  c('API-认证-15', '登出成功，旧令牌随即失效（jti 入黑名单）→ 1001', async (ctx) => {
    const u = await newUser(ctx, { nickname: '登出用户' })
    const out = await send(ctx, 'POST', '/auth/logout', { token: u.token })
    expectOk(ctx, '登出', out)
    const after = await send(ctx, 'GET', '/users/me', { token: u.token })
    expectErr(ctx, '登出后旧令牌', after, 401, 1001)
  }, { endpoint: ['POST /api/v1/auth/logout', 'GET /api/v1/users/me'] })

  c('API-认证-16', '登出：无令牌 → 1001（401）', async (ctx) => {
    const r = await send(ctx, 'POST', '/auth/logout')
    expectErr(ctx, '无令牌登出', r, 401, 1001)
  }, { endpoint: 'POST /api/v1/auth/logout' })

  c('API-认证-17', '账号被禁用：旧令牌 → 1005（先于令牌版本判断）；禁用账号登录 → 1005', async (ctx) => {
    const u = await newUser(ctx, { nickname: '禁用用户' })
    const st = await send(ctx, 'PUT', `/users/${u.id}/status`, { token: world.platform.token, body: { status: 'DISABLED' } })
    expectOk(ctx, '平台禁用账号', st)
    const me = await send(ctx, 'GET', '/users/me', { token: u.token })
    expectErr(ctx, '禁用后旧令牌访问', me, 401, 1005)
    const lr = await doLogin(ctx, u.phone, u.password)
    expectErr(ctx, '禁用账号登录（密码正确）', lr, 401, 1005)
  }, { endpoint: ['PUT /api/v1/users/{id}/status', 'GET /api/v1/users/me', 'POST /api/v1/auth/login'] })
}
