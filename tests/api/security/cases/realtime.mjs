// ST-10 WebSocket（Node 24 全局 WebSocket）。首帧鉴权 C-19（10 秒）、心跳 C-19（30 秒）、服务端按身份绑定频道（基线 6.1）。
import { BASE_URL, sleep } from '../../lib/env.mjs'
import { rq, registerUser } from './context.mjs'

const WS_URL = `${BASE_URL.replace(/^http/, 'ws')}/ws`
const PLATFORM_ONLY = ['STOCK_CHANGED', 'DASHBOARD_CHANGED']
const ORDER_TYPES = ['ORDER_CHANGED', 'STOCK_CHANGED', 'TODO_CHANGED', 'DASHBOARD_CHANGED']

function connect() {
  const ws = new WebSocket(WS_URL)
  const s = { ws, msgs: [], closed: null, opened: false }
  ws.onopen = () => { s.opened = true }
  ws.onmessage = (e) => s.msgs.push({ t: Date.now(), raw: String(e.data) })
  ws.onclose = (e) => { s.closed = { t: Date.now(), code: e.code, reason: e.reason } }
  return s
}

async function waitUntil(pred, ms) {
  const t0 = Date.now()
  while (Date.now() - t0 < ms) {
    if (pred()) return true
    await sleep(100)
  }
  return pred()
}

const parse = (raw) => { try { return JSON.parse(raw) } catch { return null } }
const typesOf = (s) => s.msgs.map((m) => parse(m.raw)?.type ?? 'RAW')

export async function run(rec, w) {
  const send = (s, obj) => s.ws.send(typeof obj === 'string' ? obj : JSON.stringify(obj))

  // ST-10-01 无首帧 → 约 10 秒后 4401
  await rec.runCase('ST-10-01', 'WebSocket 无首帧：约 10 秒后以 4401 关闭（C-19）', async (ctx) => {
    const s = connect()
    const t0 = Date.now()
    const ok = await waitUntil(() => s.closed, 20_000)
    ctx.expectTrue('20 秒内被关闭', ok)
    ctx.expect('关闭码 4401', 4401, s.closed?.code)
    const elapsed = (s.closed?.t ?? Date.now()) - t0
    ctx.expectTrue(`超时约 10 秒（实际 ${elapsed}ms，允许 8~13 秒）`, elapsed >= 8000 && elapsed <= 13000)
  }, { endpoint: 'WS /ws' })

  // ST-10-02 错误令牌首帧 → 4401
  await rec.runCase('ST-10-02', 'WebSocket 首帧为错误令牌 → 4401', async (ctx) => {
    const s = connect()
    await waitUntil(() => s.opened, 5000)
    send(s, { type: 'AUTH', token: 'eyJhbGciOiJIUzI1NiJ9.e30.invalid' })
    const ok = await waitUntil(() => s.closed, 5000)
    ctx.expectTrue('5 秒内关闭', ok)
    ctx.expect('关闭码 4401', 4401, s.closed?.code)
  }, { endpoint: 'WS /ws' })

  // ST-10-03 正确令牌 → 心跳 PONG（确认已绑定频道）
  await rec.runCase('ST-10-03', 'WebSocket 正确令牌首帧 → 连接保持；PING 得到 PONG', async (ctx) => {
    const s = connect()
    await waitUntil(() => s.opened, 5000)
    send(s, { type: 'AUTH', token: w.userM.token })
    await sleep(800)
    send(s, { type: 'PING' })
    const got = await waitUntil(() => s.msgs.some((m) => parse(m.raw)?.type === 'PONG'), 5000)
    ctx.expectTrue('收到 PONG', got)
    ctx.expect('连接未被关闭', null, s.closed)
    s.ws.close()
    ctx.record({ request: { method: 'WS', url: WS_URL, headers: {}, body: { frames: ['AUTH(token 已隐藏)', 'PING'] } }, status: 101, body: { types: typesOf(s) } })
  }, { endpoint: 'WS /ws' })

  // ST-10-04 用户不能订阅他人/平台频道；B 的会话只收到自己的事件（以 A 取袋为正对照）
  const bSess = connect()
  const aSess = connect()
  await rec.runCase('ST-10-04', 'WebSocket：用户 B 发送订阅/越权 AUTH 无法收到用户 A 与站 A、平台的事件；用户 A 收到自己的 ORDER_CHANGED（正对照）', async (ctx) => {
    await Promise.all([waitUntil(() => bSess.opened, 5000), waitUntil(() => aSess.opened, 5000)])
    send(bSess, { type: 'AUTH', token: w.userB.token })
    send(aSess, { type: 'AUTH', token: w.userA.token })
    await sleep(800)
    send(bSess, { type: 'SUBSCRIBE', channel: 'platform' })
    send(bSess, { type: 'SUBSCRIBE', channel: `user:${w.userA.id}` })
    send(bSess, { type: 'JOIN', channel: `station:${w.stA.id}` })
    send(bSess, { type: 'AUTH', token: w.plat.token }) // 二次 AUTH 试图切换为平台身份
    await sleep(500)
    const before = bSess.msgs.length
    const bag = w.bagsA.codes[1]
    const borrow = await ctx.send(rq, 'POST', '/orders', { token: w.userA.token, body: { bagCode: bag, orderType: 'PICKUP', clientRequestId: crypto.randomUUID() } })
    ctx.expect('用户 A 取袋 code 0', 0, borrow.code)
    const aGot = await waitUntil(() => aSess.msgs.some((m) => parse(m.raw)?.type === 'ORDER_CHANGED'), 8000)
    ctx.expectTrue('正对照：用户 A 收到 ORDER_CHANGED', aGot)
    await sleep(3000)
    const bNew = bSess.msgs.slice(before).map((m) => parse(m.raw)).filter(Boolean)
    const leaked = bNew.filter((m) => ORDER_TYPES.includes(m.type) || JSON.stringify(m).includes(String(borrow.data?.orderNo ?? '@@')))
    ctx.expect('用户 B 未收到任何订单/库存/待办/看板事件（命中项）', [], leaked.map((m) => m.type))
    ctx.expect('平台专属事件（STOCK_CHANGED/DASHBOARD_CHANGED）未泄露给 B', [], bNew.filter((m) => PLATFORM_ONLY.includes(m.type)).map((m) => m.type))
  }, { endpoint: ['WS /ws', 'POST /orders'] })
  bSess.ws.close()
  aSess.ws.close()

  // ST-10-05 禁用账号：下一次心跳校验时关闭连接
  const y = await registerUser('wsY')
  await rec.runCase('ST-10-05', 'WebSocket：账号被禁用后，下一次心跳（PING）连接被关闭（码 4401，C-19 心跳 30 秒）', async (ctx) => {
    const s = connect()
    await waitUntil(() => s.opened, 5000)
    send(s, { type: 'AUTH', token: y.token })
    await sleep(800)
    send(s, { type: 'PING' })
    await waitUntil(() => s.msgs.some((m) => parse(m.raw)?.type === 'PONG'), 5000)
    ctx.expectTrue('禁用前心跳得到 PONG', s.msgs.some((m) => parse(m.raw)?.type === 'PONG'))
    const dis = await ctx.send(rq, 'PUT', `/users/${y.id}/status`, { token: w.plat.token, body: { status: 'DISABLED' } })
    ctx.expect('禁用 code 0', 0, dis.code)
    await sleep(31_000) // 等待超过一个心跳周期
    send(s, { type: 'PING' })
    const closed = await waitUntil(() => s.closed, 8000)
    ctx.expectTrue('下一次心跳后连接被关闭', closed)
    ctx.expect('关闭码 4401（令牌失效/账号禁用）', 4401, s.closed?.code)
    const after = s.msgs.filter((m) => parse(m.raw)?.type === 'PONG').length
    ctx.expect('禁用后不再返回 PONG（PONG 次数仍为禁用前的 1）', 1, after)
  }, { endpoint: ['WS /ws', 'PUT /users/{id}/status'] })
}
