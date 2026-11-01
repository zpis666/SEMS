// 浏览器上下文与页面检查：令牌注入（sessionStorage，SDS 10.3）、console 错误收集、横向滚动检查（F2-00 第 6 条）。

// 注入脚本会被序列化到页面中执行，不能引用模块内变量，键名须写死（与 stores/user.js 的 sems.token 一致）
function setTokenInit(token) {
  try {
    sessionStorage.setItem('sems.token', token)
  } catch {
    // 存储不可用时页面按未登录处理，用例会在断言处失败
  }
}

// 与当前项目相同的视口与设备参数新建上下文；token 为空则为未登录上下文
export async function newContextFor(browser, testInfo, { token } = {}) {
  const { viewport, isMobile, hasTouch, deviceScaleFactor, locale, timezoneId } = testInfo.project.use
  const context = await browser.newContext({ viewport, isMobile, hasTouch, deviceScaleFactor, locale, timezoneId })
  if (token) await context.addInitScript(setTokenInit, token)
  return context
}

// 收集页面 console error 与未捕获异常；忽略 favicon 404（index.html 未声明图标）
export function collectPageErrors(page) {
  const errors = []
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`))
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return
    const where = msg.location()?.url ?? ''
    if (/favicon/i.test(where) || /favicon/i.test(msg.text())) return
    errors.push(`console: ${msg.text()}`)
  })
  return errors
}

// documentElement 的横向滚动尺寸（F2-00 第 6 条：scrollWidth <= clientWidth）
export async function scrollMetrics(page) {
  return page.evaluate(() => ({
    path: `${location.pathname}${location.search}`,
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }))
}

export function hasNoOverflow(metrics) {
  return metrics.scrollWidth <= metrics.clientWidth
}
