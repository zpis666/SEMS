import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computeReconnectDelay, useWsStore, WS_RESYNC_EVENT, WS_UNAUTHORIZED_EVENT } from '@/stores/ws'

// 假 WebSocket：记录发送内容，测试中手动触发 open / message / close
class FakeWebSocket {
  static instances = []
  constructor(url) {
    this.url = url
    this.readyState = 0
    this.sent = []
    FakeWebSocket.instances.push(this)
  }
  send(data) {
    this.sent.push(JSON.parse(data))
  }
  close() {
    this.readyState = 3
  }
  open() {
    this.readyState = 1
    this.onopen?.()
  }
  receive(message) {
    this.onmessage?.({ data: JSON.stringify(message) })
  }
  drop(code = 1006) {
    this.readyState = 3
    this.onclose?.({ code })
  }
}

const last = () => FakeWebSocket.instances.at(-1)

beforeEach(() => {
  vi.useFakeTimers()
  FakeWebSocket.instances = []
  vi.stubGlobal('WebSocket', FakeWebSocket)
  setActivePinia(createPinia())
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

// UT-FE：ws store（基线 6.1、SDS 7.3.5；C-19、C-24）
describe('ws 连接与首帧', () => {
  it('连接地址按页面协议与主机拼接，首帧为 AUTH', () => {
    const ws = useWsStore()
    ws.connect('tok-1')
    expect(FakeWebSocket.instances).toHaveLength(1)
    expect(last().url).toBe('ws://localhost:3000/ws')
    expect(ws.status).toBe('connecting')

    last().open()
    expect(ws.status).toBe('open')
    expect(last().sent[0]).toEqual({ type: 'AUTH', token: 'tok-1' })
  })

  it('每 C-19（30 秒）发送一次 PING', () => {
    const ws = useWsStore()
    ws.connect('tok-1')
    last().open()
    vi.advanceTimersByTime(30_000)
    expect(last().sent.filter((m) => m.type === 'PING')).toHaveLength(1)
    vi.advanceTimersByTime(30_000)
    expect(last().sent.filter((m) => m.type === 'PING')).toHaveLength(2)
  })

  it('同一令牌重复 connect 不新建连接', () => {
    const ws = useWsStore()
    ws.connect('tok-1')
    ws.connect('tok-1')
    expect(FakeWebSocket.instances).toHaveLength(1)
  })
})

describe('断线重连（C-24：1 秒起倍增，上限 30 秒）', () => {
  it('退避序列为 1、2、4、8、16、30、30 秒', () => {
    expect([0, 1, 2, 3, 4, 5, 6].map(computeReconnectDelay)).toEqual([1000, 2000, 4000, 8000, 16000, 30000, 30000])
  })

  it('断线后按退避间隔重连，间隔到达前不新建连接', () => {
    const ws = useWsStore()
    ws.connect('tok-1')
    const delays = [1000, 2000, 4000, 8000, 16000, 30000, 30000]
    for (const delay of delays) {
      last().drop()
      expect(ws.status).toBe('closed')
      const before = FakeWebSocket.instances.length
      vi.advanceTimersByTime(delay - 1)
      expect(FakeWebSocket.instances.length).toBe(before)
      vi.advanceTimersByTime(1)
      expect(FakeWebSocket.instances.length).toBe(before + 1)
    }
  })

  it('连接成功后退避计数清零', () => {
    const ws = useWsStore()
    ws.connect('tok-1')
    last().drop()
    vi.advanceTimersByTime(1000)
    last().open()
    expect(ws.retry).toBe(0)
    last().drop()
    vi.advanceTimersByTime(1000) // 再次从 1 秒开始
    expect(FakeWebSocket.instances).toHaveLength(3)
  })
})

describe('4401、登出与 resync', () => {
  it('关闭码 4401 不重连，并发出未认证事件交由应用层处理', () => {
    const ws = useWsStore()
    const onUnauthorized = vi.fn()
    ws.subscribe(WS_UNAUTHORIZED_EVENT, onUnauthorized)
    ws.connect('tok-1')
    last().open()
    last().drop(4401)
    vi.advanceTimersByTime(120_000)
    expect(FakeWebSocket.instances).toHaveLength(1)
    expect(onUnauthorized).toHaveBeenCalledTimes(1)
    expect(ws.status).toBe('closed')
  })

  it('logout（disconnect）后不再重连，状态回到 idle', () => {
    const ws = useWsStore()
    ws.connect('tok-1')
    last().open()
    ws.disconnect()
    last().drop(1006) // 旧连接的关闭事件到达时也不得重连
    vi.advanceTimersByTime(120_000)
    expect(FakeWebSocket.instances).toHaveLength(1)
    expect(ws.status).toBe('idle')
  })

  it('首次连接成功不广播 resync；重连成功后在 AUTH_OK 时广播一次', () => {
    const ws = useWsStore()
    const onResync = vi.fn()
    ws.subscribe(WS_RESYNC_EVENT, onResync)

    ws.connect('tok-1')
    last().open()
    last().receive({ type: 'AUTH_OK' })
    expect(onResync).not.toHaveBeenCalled()

    last().drop()
    vi.advanceTimersByTime(1000)
    last().open()
    expect(last().sent[0]).toEqual({ type: 'AUTH', token: 'tok-1' })
    last().receive({ type: 'AUTH_OK' })
    expect(onResync).toHaveBeenCalledTimes(1)

    last().receive({ type: 'AUTH_OK' }) // 同一次重连只广播一次
    expect(onResync).toHaveBeenCalledTimes(1)
  })

  it('回到前台（visibilitychange）时广播 resync，登出后不广播', () => {
    const ws = useWsStore()
    const onResync = vi.fn()
    ws.subscribe(WS_RESYNC_EVENT, onResync)
    const setVisible = (value) =>
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => value })

    setVisible('visible')
    document.dispatchEvent(new Event('visibilitychange'))
    expect(onResync).not.toHaveBeenCalled() // 未登录时不广播

    ws.connect('tok-1')
    document.dispatchEvent(new Event('visibilitychange'))
    expect(onResync).toHaveBeenCalledTimes(1)

    ws.disconnect()
    document.dispatchEvent(new Event('visibilitychange'))
    expect(onResync).toHaveBeenCalledTimes(1)
  })
})

describe('消息分发', () => {
  it('业务消息按 type 分发给订阅者，取消订阅后不再收到', () => {
    const ws = useWsStore()
    const handler = vi.fn()
    const off = ws.subscribe('ORDER_CHANGED', handler)
    ws.connect('tok-1')
    last().open()

    last().receive({ type: 'ORDER_CHANGED', data: { orderNo: 'OD1', status: 'IN_USE' } })
    expect(handler).toHaveBeenCalledWith({ orderNo: 'OD1', status: 'IN_USE' })

    off()
    last().receive({ type: 'ORDER_CHANGED', data: { orderNo: 'OD2' } })
    expect(handler).toHaveBeenCalledTimes(1)
  })

  it('PONG 与非 JSON 消息被忽略，不影响连接', () => {
    const ws = useWsStore()
    const handler = vi.fn()
    ws.subscribe('PONG', handler)
    ws.connect('tok-1')
    last().open()
    last().receive({ type: 'PONG' })
    last().onmessage({ data: '<<not json>>' })
    expect(handler).not.toHaveBeenCalled()
    expect(ws.status).toBe('open')
  })
})
