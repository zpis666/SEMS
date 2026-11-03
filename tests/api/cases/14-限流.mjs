// 14-限流（最后执行）：连续 5 次错误密码 → 1003（C-10）；验证码 20/分钟、登录 10/分钟 → 5001（C-14，HTTP 429）。
// 触发 5001 的用例放在最后，结束后等待 65 秒，使固定窗口复位，不影响下一次运行。
import { randomPassword, randomPhone, request } from '../lib/client.mjs'
import { sleep } from '../lib/env.mjs'
import { doLogin, doRegister, expectErr, expectOk, freshCaptcha, newUser, send } from './_common.mjs'

const WINDOW_MS = 65_000

export default async function (t) {
  const { case: c, world } = t

  c('API-限流-01', '账号锁定：同一手机号连续 5 次密码错误 → 1002；第 6 次（密码正确）→ 1003（401）', async (ctx) => {
    const phone = randomPhone('136')
    const password = randomPassword()
    const reg = await doRegister(ctx, { phone, password, nickname: '锁定用户' })
    expectOk(ctx, '注册', reg)
    for (let i = 1; i <= 5; i++) {
      const r = await doLogin(ctx, phone, 'Wrong12345')
      expectErr(ctx, `第 ${i} 次错误密码`, r, 401, 1002)
    }
    const locked = await doLogin(ctx, phone, password)
    expectErr(ctx, '第 6 次（密码正确但已锁定）', locked, 401, 1003)
  }, { endpoint: ['POST /api/v1/auth/register', 'POST /api/v1/auth/login'] })

  c('API-限流-02', '验证码限流：等待窗口复位后，同一 IP 第 21 次获取验证码 → 5001（429）', async (ctx) => {
    await sleep(WINDOW_MS)
    let last = null
    for (let i = 1; i <= 21; i++) {
      last = await send(ctx, 'GET', '/auth/captcha')
      if (i <= 20) ctx.expect(`第 ${i} 次验证码（窗口内允许）`, 0, last.code)
    }
    expectErr(ctx, '第 21 次', last, 429, 5001)
  }, { endpoint: 'GET /api/v1/auth/captcha' })

  c('API-限流-03', '登录限流：验证码窗口内，同一 IP 第 11 次登录请求 → 5001（429）；前 10 次为验证码错误 1004', async (ctx) => {
    await sleep(WINDOW_MS)
    const phone = randomPhone('136')
    let last = null
    for (let i = 1; i <= 11; i++) {
      last = await send(ctx, 'POST', '/auth/login', { body: { phone, password: 'Wrong12345', captchaId: 'none', captchaCode: 'ZZZZZZ' } })
      if (i <= 10) ctx.expect(`第 ${i} 次（窗口内允许，验证码错）`, 1004, last.code)
    }
    expectErr(ctx, '第 11 次', last, 429, 5001)
  }, { endpoint: 'POST /api/v1/auth/login' })

  c('API-限流-04', '限流复位：等待 65 秒后，正常获取验证码并登录成功', async (ctx) => {
    await sleep(WINDOW_MS)
    const u = await newUser(ctx, { nickname: '复位后用户' })
    ctx.expectTrue('复位后登录成功并取得令牌', typeof u.token === 'string' && u.token.length > 20)
  }, { endpoint: ['POST /api/v1/auth/login', 'GET /api/v1/auth/captcha'] })

  c('API-限流-05', '收尾：再等待 65 秒，使本轮登录/验证码窗口复位（供下一次运行）', async (ctx) => {
    await sleep(WINDOW_MS)
    ctx.expectTrue('已等待', true)
  })
}
