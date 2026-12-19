// 页面转场与路由滚动的握手（动效规范第 9.3 节）。
// 页面转场是"旧页退完、新页才创建"，而路由的 scrollBehavior 在导航确认后的下一拍才被调用——那时旧页面还在。
// 两条信号把两边对齐：
//   1. stageSettled   新页面已进 DOM → scrollBehavior 可以开始处理滚动了
//   2. stageHandover  scrollBehavior 处理完滚动 → RouteStage 可以开始入场（此时页面已在正确的滚动位置）

const leaving = new Set()
const settleWaiters = new Set()
const handoverWaiters = new Set()

function flush(waiters) {
  for (const resolve of [...waiters]) resolve()
  waiters.clear()
}

function wait(waiters, timeout) {
  return new Promise((resolve) => {
    const done = () => {
      waiters.delete(done)
      clearTimeout(timer)
      resolve()
    }
    const timer = setTimeout(done, timeout)
    waiters.add(done)
  })
}

// 旧页面开始退场；返回的令牌用于销账
export function stageLeaveStarted() {
  const token = {}
  leaving.add(token)
  return token
}

// 新页面已创建（或这一轮转场不会再有下文）：销账。没有页面在退场时放行等待中的 scrollBehavior
export function stageSettled(token) {
  if (token) leaving.delete(token)
  if (leaving.size === 0) flush(settleWaiters)
}

// scrollBehavior 用它等新页面进 DOM；没有转场在跑时立即放行，超时兜底保证不会卡住滚动
export function waitForStage(timeout = 1500) {
  return leaving.size === 0 ? Promise.resolve() : wait(settleWaiters, timeout)
}

// scrollBehavior 处理完滚动后调用
export function stageHandover() {
  flush(handoverWaiters)
}

// RouteStage 用它等滚动就位再开始入场；超时兜底保证页面不会一直藏着
export function waitForHandover(timeout = 800) {
  return wait(handoverWaiters, timeout)
}
