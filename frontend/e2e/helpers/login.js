// UI 登录（PG-01）。验证码由页面自身加载：监听页面发出的 GET /auth/captcha，取最新一次的 captchaId，
// 再从 Redis 读答案（SDS 9.2），避免与页面的验证码错位。
import { captchaAnswer } from './captcha.js'
import { sleep } from './api.js'

const WATCH = new WeakMap()

// 每个页面只挂一次监听；须在首次导航前调用，才能捕获守卫跳转后登录页发出的验证码请求
export function captchaWatch(page) {
  if (WATCH.has(page)) return WATCH.get(page)
  const state = { last: null }
  WATCH.set(page, state)
  page.on('response', (res) => {
    if (res.request().method() !== 'GET' || !res.url().includes('/api/v1/auth/captcha')) return
    res
      .json()
      .then((json) => {
        state.last = json
      })
      .catch(() => {})
  })
  return state
}

async function waitForCaptcha(page, state, timeout = 15_000) {
  const deadline = Date.now() + timeout
  while (!state.last) {
    if (Date.now() > deadline) throw new Error('登录页未获取到验证码')
    await page.waitForTimeout(100)
  }
  return state.last
}

// 以手机号与口令在登录页登录。
// startUrl 为空时假定页面已在登录页（如守卫跳转 /login?redirect=...），不再导航，以保留 redirect 参数。
// 登录被限流（5001，页面提示"操作过于频繁"）时等待 65 秒并刷新登录页重试。
export async function uiLogin(page, { phone, password, startUrl } = {}) {
  const state = captchaWatch(page)
  if (startUrl) {
    state.last = null
    await page.goto(startUrl, { waitUntil: 'domcontentloaded' })
  }
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    const captcha = await waitForCaptcha(page, state)
    if (captcha.code !== 0 || !captcha.data?.captchaId) {
      if (captcha.code === 5001 && attempt < 4) {
        console.log('RATE_LIMITED 登录页验证码，等待 65 秒后刷新')
        await sleep(65_000)
        state.last = null
        await page.reload({ waitUntil: 'domcontentloaded' })
        continue
      }
      throw new Error(`验证码获取失败：${captcha.code} ${captcha.message ?? ''}`)
    }
    const answer = await captchaAnswer(captcha.data.captchaId)
    await page.getByPlaceholder('请输入 11 位手机号').fill(phone)
    await page.getByPlaceholder('请输入密码').fill(password)
    await page.getByPlaceholder('请输入验证码').fill(answer)
    await page.getByRole('button', { name: '登录', exact: true }).click()
    const left = await page
      .waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 15_000 })
      .then(() => true)
      .catch(() => false)
    if (left) return new URL(page.url())
    const alert = ((await page.locator('.sems-login__alert').textContent().catch(() => '')) ?? '').trim()
    if (/过于频繁/.test(alert) && attempt < 4) {
      console.log('RATE_LIMITED 登录，等待 65 秒后重试')
      await sleep(65_000)
      state.last = null
      await page.reload({ waitUntil: 'domcontentloaded' })
      continue
    }
    throw new Error(`登录未跳转（页面提示：${alert || '无'}）`)
  }
  throw new Error('登录重试次数用尽')
}
