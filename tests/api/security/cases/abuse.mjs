// ST-07 暴力破解与限流。突发用例各自前置 quietFor(65s) 以开启新的固定窗口（C-14 每 Redis 库、每 IP / 每用户）。
// 本线只用 8082 实例（Redis 库 1），与 T1/T3/T4 互不占用限流计数。Nginx 限流（C-22、HTTP 429 无业务码）不在 dev 实例上，见 README。
import { randomUUID } from 'node:crypto'
import { randomPassword, randomPhone, newCaptcha } from '../../lib/client.mjs'
import { sleep } from '../../lib/env.mjs'
import { rq, markHit, quietFor, captchaPaced, loginRaw, registerUser, tokenFor, nonexistentBag, PHONE_PREFIX } from './context.mjs'

const WRONG = 'WrongPass1'
const CAPTCHA_TTL_MS = 185_000 // C-11 验证码有效期 3 分钟，多等 5 秒余量

export async function run(rec, w) {
  const victim = await registerUser('lockV') // 仅用于锁定用例（注册即登录一次，之后不再使用其令牌）
  const replayUser = await registerUser('replayM') // 验证码重放用例
  const orderUser = await registerUser('burstO') // 取袋突发用例（每用户计数，与其他用例隔离）

  // ---------- 窗口 W1：连续错误口令锁定（C-10 5 次/15 分钟） ----------
  await quietFor(65_000)
  const lockSeq = []
  await rec.runCase('ST-07-01', '连续 5 次错误口令 → 锁定；锁定期内正确口令仍 1003', async (ctx) => {
    for (let i = 1; i <= 5; i += 1) {
      const r = await ctx.send(loginRaw, victim.phone, WRONG)
      lockSeq.push(r.code)
      if (i <= 4) ctx.expect(`第 ${i} 次错误口令：1002`, 1002, r.code)
    }
    ctx.expectTrue(`第 5 次错误口令：1002 或 1003（记录值 ${lockSeq[4]}）`, [1002, 1003].includes(lockSeq[4]))
    const ok = await ctx.send(loginRaw, victim.phone, victim.password)
    ctx.expect('锁定期内正确口令：HTTP 401 / code 1003', { status: 401, code: 1003 }, { status: ok.status, code: ok.code })
  }, { endpoint: 'POST /auth/login' })

  await rec.runCase('ST-07-02', '账号枚举：不存在的手机号与存在的手机号（错误口令）返回同一业务码与文案', async (ctx) => {
    const ghost = randomPhone(PHONE_PREFIX)
    const a = await ctx.send(loginRaw, ghost, randomPassword())
    const b = await ctx.send(loginRaw, w.userB.phone, WRONG)
    ctx.expect('业务码一致', a.code, b.code)
    ctx.expect('HTTP 状态一致', a.status, b.status)
    ctx.expect('文案一致', a.message, b.message)
    ctx.expect('不存在账号为 1002', 1002, a.code)
  }, { endpoint: 'POST /auth/login' })

  await rec.runCase('ST-07-03', '验证码错误 → 1004（HTTP 400）', async (ctx) => {
    const c = await captchaPaced()
    const r = await ctx.send(loginRaw, w.userM.phone, w.userM.password, { captchaId: c.captchaId, captchaCode: 'ZZZZ' })
    ctx.expect('HTTP 400 / code 1004', { status: 400, code: 1004 }, { status: r.status, code: r.code })
  }, { endpoint: 'POST /auth/login' })

  // ---------- 窗口 W2：验证码重放（同一验证码第二次必须失败） ----------
  await quietFor(65_000)
  await rec.runCase('ST-07-04', '验证码重放：同一验证码使用两次，第二次 1004', async (ctx) => {
    const c = await captchaPaced()
    const first = await ctx.send(loginRaw, replayUser.phone, replayUser.password, c)
    ctx.expect('第一次（正确验证码与口令）code 0', 0, first.code)
    const second = await ctx.send(loginRaw, replayUser.phone, replayUser.password, c)
    ctx.expect('第二次（重放）HTTP 400 / code 1004', { status: 400, code: 1004 }, { status: second.status, code: second.code })
  }, { endpoint: 'POST /auth/login' })

  // ---------- 验证码过期（C-11，实际等待） ----------
  await rec.runCase('ST-07-05', '验证码过期：获取后等待 185 秒再用正确答案登录 → 1004', async (ctx) => {
    const c = await captchaPaced()
    ctx.record({ request: { method: 'GET', url: 'captcha-issued', headers: {}, body: { captchaId: c.captchaId } }, status: 200, body: { note: '答案已在提交前读取，等待 185 秒后提交' } })
    await sleep(CAPTCHA_TTL_MS)
    const r = await ctx.send(loginRaw, w.userM.phone, w.userM.password, c)
    ctx.expect('HTTP 400 / code 1004（过期）', { status: 400, code: 1004 }, { status: r.status, code: r.code })
  }, { endpoint: 'POST /auth/login' })

  // ---------- 窗口 W3：登录突发 11 次 → 第 11 次 5001（HTTP 429） ----------
  await quietFor(65_000)
  await rec.runCase('ST-07-06', '登录突发 11 次/分：前 10 次口令错误 1002，第 11 次 5001（HTTP 429）', async (ctx) => {
    for (let i = 1; i <= 11; i += 1) {
      markHit('captcha')
      const c = await newCaptcha()
      markHit('login')
      const r = await ctx.send(rq, 'POST', '/auth/login', { body: { phone: randomPhone(PHONE_PREFIX), password: WRONG, captchaId: c.captchaId, captchaCode: c.captchaCode } })
      if (i <= 10) ctx.expect(`第 ${i} 次：1002`, 1002, r.code)
      else ctx.expect('第 11 次：HTTP 429 / code 5001', { status: 429, code: 5001 }, { status: r.status, code: r.code })
    }
  }, { endpoint: 'POST /auth/login' })

  // ---------- 窗口 W4：取袋突发 21 次/分（C-14 每用户 20 次） ----------
  await quietFor(65_000)
  await rec.runCase('ST-07-07', '取袋突发 21 次/分（同一用户）：前 20 次 3002（袋不存在），第 21 次 5001', async (ctx) => {
    for (let i = 1; i <= 21; i += 1) {
      const r = await ctx.send(rq, 'POST', '/orders', { token: orderUser.token, body: { bagCode: nonexistentBag(100 + i), orderType: 'PICKUP', clientRequestId: randomUUID() } })
      if (i <= 20) ctx.expect(`第 ${i} 次：3002`, 3002, r.code)
      else ctx.expect('第 21 次：HTTP 429 / code 5001', { status: 429, code: 5001 }, { status: r.status, code: r.code })
    }
  }, { endpoint: 'POST /orders' })

  // 限流窗口结束后恢复：正常口令登录成功（限流只作用于超限窗口）
  await quietFor(65_000)
  await rec.runCase('ST-07-08', '限流窗口结束后恢复：正常口令登录返回令牌', async (ctx) => {
    const s = await tokenFor(w.userM.phone, w.userM.password)
    ctx.expect('返回令牌', true, typeof s.token === 'string' && s.token.length > 20)
  }, { endpoint: 'POST /auth/login' })
}
