// ST-03 令牌伪造、ST-04 会话吊销。JWT 密钥只在内存中用于签名（JwtService：密钥 = SEMS_JWT_SECRET 的 UTF-8 字节），不打印、不入证据。
import { createHmac, randomBytes } from 'node:crypto'
import { readDotEnv } from '../../lib/env.mjs'
import { getAccount } from '../../lib/accounts.mjs'
import { randomPassword } from '../../lib/client.mjs'
import { rq, registerUser, createStaff, tokenFor } from './context.mjs'

const b64u = (x) => Buffer.from(x).toString('base64url')
const parts = (tok) => tok.split('.')
const decodePayload = (tok) => JSON.parse(Buffer.from(parts(tok)[1], 'base64url').toString('utf8'))
function sign(header, payload, key, alg = 'HS256') {
  const h = b64u(JSON.stringify(header))
  const p = b64u(JSON.stringify(payload))
  const mac = createHmac(alg === 'HS512' ? 'sha512' : 'sha256', key).update(`${h}.${p}`).digest('base64url')
  return `${h}.${p}.${mac}`
}

export async function run(rec, w) {
  const secret = readDotEnv().SEMS_JWT_SECRET
  if (!secret) throw new Error('deploy/docker/.env 缺少 SEMS_JWT_SECRET（ST-03 白盒伪造需要）')
  const key = Buffer.from(secret, 'utf8')
  const base = w.userM.token
  const pl = decodePayload(base)
  const hdr = { alg: 'HS256', typ: 'JWT' }
  // probe(token, headers)：访问需要登录的 GET /users/me；headers 用于构造非标准 Authorization
  const probe = (token, headers) => rq('GET', '/users/me', { token, headers })

  // ---------- ST-03 令牌伪造 ----------
  await rec.runCase('ST-03-00', '对照：未篡改的真实令牌可访问 /users/me（正对照）', async (ctx) => {
    const r = await ctx.send(probe, base)
    ctx.expect('HTTP 200 / code 0', { status: 200, code: 0 }, { status: r.status, code: r.code })
  }, { endpoint: 'GET /users/me' })

  const forged = [
    ['ST-03-01', '篡改载荷 role=PLATFORM_ADMIN，沿用原签名', () => `${parts(base)[0]}.${b64u(JSON.stringify({ ...pl, role: 'PLATFORM_ADMIN' }))}.${parts(base)[2]}`],
    ['ST-03-02', '篡改载荷 role=PLATFORM_ADMIN，并用正确密钥重签（与 sys_user 角色不一致）', () => sign(hdr, { ...pl, role: 'PLATFORM_ADMIN' }, key)],
    ['ST-03-03', '篡改载荷 sub 指向平台管理员并用正确密钥重签', () => sign(hdr, { ...pl, sub: w.plat.id, role: 'PLATFORM_ADMIN' }, key)],
    ['ST-03-04', 'alg=none（空签名）', () => `${b64u(JSON.stringify({ alg: 'none', typ: 'JWT' }))}.${b64u(JSON.stringify(pl))}.`],
    ['ST-03-05', 'alg=None（大小写变体，空签名）', () => `${b64u(JSON.stringify({ alg: 'None', typ: 'JWT' }))}.${b64u(JSON.stringify(pl))}.`],
    ['ST-03-06', 'HS512 且使用正确密钥（算法不是固定 HS256）', () => sign({ alg: 'HS512', typ: 'JWT' }, pl, key, 'HS512')],
    ['ST-03-07', '错误密钥 HS256（48 字节随机）', () => sign(hdr, pl, randomBytes(48))],
    ['ST-03-08', '过期令牌（exp 为 1 分钟前，正确密钥签名）', () => sign(hdr, { ...pl, exp: Math.floor(Date.now() / 1000) - 60 }, key)],
    ['ST-03-09', '畸形令牌（两段）', () => 'abc.def'],
    ['ST-03-10', '畸形令牌（非 JSON 段）', () => 'a.b.c'],
  ]
  for (const [id, title, make] of forged) {
    await rec.runCase(id, `令牌伪造：${title} → 1001`, async (ctx) => {
      const r = await ctx.send(probe, make())
      ctx.expect('HTTP 401 / code 1001', { status: 401, code: 1001 }, { status: r.status, code: r.code })
    }, { endpoint: 'GET /users/me' })
  }

  await rec.runCase('ST-03-11', '缺失 Authorization 头 → 1001', async (ctx) => {
    const r = await ctx.send(probe, undefined)
    ctx.expect('HTTP 401 / code 1001', { status: 401, code: 1001 }, { status: r.status, code: r.code })
  }, { endpoint: 'GET /users/me' })

  await rec.runCase('ST-03-12', '"Bearer " 后为空串 → 1001', async (ctx) => {
    const r = await ctx.send(probe, undefined, { Authorization: 'Bearer ' })
    ctx.expect('HTTP 401 / code 1001', { status: 401, code: 1001 }, { status: r.status, code: r.code })
  }, { endpoint: 'GET /users/me' })

  await rec.runCase('ST-03-13', '非 Bearer 方案（Basic）携带有效令牌 → 1001', async (ctx) => {
    const r = await ctx.send(probe, undefined, { Authorization: `Basic ${Buffer.from(base).toString('base64')}` })
    ctx.expect('HTTP 401 / code 1001', { status: 401, code: 1001 }, { status: r.status, code: r.code })
  }, { endpoint: 'GET /users/me' })

  // ---------- ST-04 会话吊销 ----------
  // 4a 登出：每种身份用新登录的令牌登出，登出后重放 → 1001（即矩阵 A04 登出单元，由此覆盖）
  const pa = getAccount('sec-admin')
  const sessions = [
    ['平台管理员', pa.phone, pa.password],
    ['站管 A', w.staffA.phone, w.staffA.password],
    ['用户 M', w.userM.phone, w.userM.password],
  ]
  let idx = 0
  for (const [who, phone, password] of sessions) {
    idx += 1
    await rec.runCase(`ST-04-0${idx}`, `登出后重放：${who}（新登录的令牌）→ 登出 0、重放 1001`, async (ctx) => {
      const s = await tokenFor(phone, password)
      const out = await ctx.send(rq, 'POST', '/auth/logout', { token: s.token })
      ctx.expect('登出 code 0', 0, out.code)
      const rep = await ctx.send(probe, s.token)
      ctx.expect('重放 HTTP 401 / code 1001', { status: 401, code: 1001 }, { status: rep.status, code: rep.code })
      const live = await ctx.send(probe, w.plat.token)
      ctx.expect('其他会话不受影响（平台共享会话仍 code 0）', 0, live.code)
    }, { endpoint: ['POST /auth/logout', 'GET /users/me'] })
  }

  // 4b 禁用：禁用后重放 → 1005（优先于角色/站点/token_version 比对）
  const x = await registerUser('disX')
  await rec.runCase('ST-04-04', '禁用账号后重放旧令牌 → 1005', async (ctx) => {
    const dis = await ctx.send(rq, 'PUT', `/users/${x.id}/status`, { token: w.plat.token, body: { status: 'DISABLED' } })
    ctx.expect('禁用 code 0', 0, dis.code)
    const rep = await ctx.send(probe, x.token)
    ctx.expect('HTTP 401 / code 1005', { status: 401, code: 1005 }, { status: rep.status, code: rep.code })
  }, { endpoint: ['PUT /users/{id}/status', 'GET /users/me'] })

  await rec.runCase('ST-04-05', '平台管理员不得禁用自己 → 3001', async (ctx) => {
    const r = await ctx.send(rq, 'PUT', `/users/${w.plat.id}/status`, { token: w.plat.token, body: { status: 'DISABLED' } })
    ctx.expect('code 3001', 3001, r.code)
  }, { endpoint: 'PUT /users/{id}/status' })

  // 4c 改密：旧令牌 → 1001；新口令可登录
  const y = await registerUser('pwdY')
  await rec.runCase('ST-04-06', '改密后旧令牌重放 → 1001；新口令可登录并可访问', async (ctx) => {
    const np = randomPassword()
    const ch = await ctx.send(rq, 'PUT', '/users/me/password', { token: y.token, body: { oldPassword: y.password, newPassword: np } })
    ctx.expect('改密 code 0', 0, ch.code)
    const rep = await ctx.send(probe, y.token)
    ctx.expect('旧令牌 HTTP 401 / code 1001', { status: 401, code: 1001 }, { status: rep.status, code: rep.code })
    const fresh = await tokenFor(y.phone, np)
    const ok = await ctx.send(probe, fresh.token)
    ctx.expect('新令牌 code 0', 0, ok.code)
  }, { endpoint: ['PUT /users/me/password', 'GET /users/me'] })

  // 4d 改站点：站管绑定站变更后旧令牌 → 1001
  const tmp = await createStaff(w.plat.token, w.stC.id, 'tmpC')
  await rec.runCase('ST-04-07', '站管改绑站点后旧令牌重放 → 1001', async (ctx) => {
    const up = await ctx.send(rq, 'PUT', `/users/${tmp.id}`, { token: w.plat.token, body: { nickname: 'sec-tmpC', role: 'STATION_ADMIN', stationId: w.stA.id } })
    ctx.expect('改绑 code 0', 0, up.code)
    const rep = await ctx.send(probe, tmp.token)
    ctx.expect('旧令牌 HTTP 401 / code 1001', { status: 401, code: 1001 }, { status: rep.status, code: rep.code })
  }, { endpoint: ['PUT /users/{id}', 'GET /users/me'] })

  // 4e 密码重置：旧令牌 → 1001；初始口令登录后受 1006 限制，改密白名单可用
  const z = await registerUser('rstZ')
  await rec.runCase('ST-04-08', '密码重置后旧令牌 → 1001；初始口令登录受 1006 限制', async (ctx) => {
    const rs = await ctx.send(rq, 'POST', `/users/${z.id}/password-reset`, { token: w.plat.token })
    ctx.expect('重置 code 0', 0, rs.code)
    const init = rs.data?.initialPassword
    const rep = await ctx.send(probe, z.token)
    ctx.expect('旧令牌 HTTP 401 / code 1001', { status: 401, code: 1001 }, { status: rep.status, code: rep.code })
    const s = await tokenFor(z.phone, init)
    ctx.expect('登录返回 mustChangePassword=true', true, s.user.mustChangePassword === true)
    const blocked = await ctx.send(rq, 'GET', '/stations', { token: s.token })
    ctx.expect('未改密访问受限接口 HTTP 403 / code 1006', { status: 403, code: 1006 }, { status: blocked.status, code: blocked.code })
    const ch = await ctx.send(rq, 'PUT', '/users/me/password', { token: s.token, body: { oldPassword: init, newPassword: randomPassword() } })
    ctx.expect('白名单：改密接口 code 0', 0, ch.code)
  }, { endpoint: ['POST /users/{id}/password-reset', 'GET /stations', 'PUT /users/me/password'] })

  return { sessionsChecked: sessions.length }
}
