import { defineStore } from 'pinia'
import { ref } from 'vue'
import { WS_HEARTBEAT_SECONDS, WS_RECONNECT_INITIAL_MS, WS_RECONNECT_MAX_MS } from '@/constants/limits'

// WebSocket 推送 store（基线 6.1、SDS 7.3.5）
// 本地事件总线自实现（不引入 mitt）：服务端消息按 type 分发；连接级事件见下方常量

export const WS_RESYNC_EVENT = 'ws:resync' // 重连成功或回到前台：页面重拉当前数据
export const WS_UNAUTHORIZED_EVENT = 'ws:unauthorized' // 关闭码 4401：由应用层清登录态并跳登录

const WS_CLOSE_UNAUTHORIZED = 4401 // 连接级关闭码，不属于第 7 章业务错误码
const READY_OPEN = 1

// C-24 指数退避：第 attempt 次（从 0 开始）重连前等待的毫秒数，上限 30 秒
export function computeReconnectDelay(attempt) {
  return Math.min(WS_RECONNECT_INITIAL_MS * 2 ** attempt, WS_RECONNECT_MAX_MS)
}

export const useWsStore = defineStore('ws', () => {
  const status = ref('idle') // idle | connecting | open | closed
  const retry = ref(0)

  // 连接相关的可变内部状态放在闭包里，不进入响应式 state
  let socket = null
  let token = null
  let manualClose = false
  let heartbeatTimer = null
  let reconnectTimer = null
  let wasOpened = false
  let pendingResync = false
  const listeners = new Map()

  function subscribe(type, handler) {
    if (!listeners.has(type)) listeners.set(type, new Set())
    listeners.get(type).add(handler)
    return () => listeners.get(type)?.delete(handler)
  }

  function publish(type, data) {
    for (const handler of [...(listeners.get(type) ?? [])]) {
      try {
        handler(data)
      } catch (err) {
        // 单个订阅者出错不影响其他订阅者
        console.error(`[ws] handler for ${type} failed`, err)
      }
    }
  }

  function send(message) {
    if (socket?.readyState === READY_OPEN) socket.send(JSON.stringify(message))
  }

  function startHeartbeat() {
    stopHeartbeat()
    heartbeatTimer = setInterval(() => send({ type: 'PING' }), WS_HEARTBEAT_SECONDS * 1000)
  }

  function stopHeartbeat() {
    clearInterval(heartbeatTimer)
    heartbeatTimer = null
  }

  function onMessage(raw) {
    let msg
    try {
      msg = JSON.parse(raw)
    } catch {
      return
    }
    if (!msg || typeof msg.type !== 'string') return
    if (msg.type === 'AUTH_OK') {
      if (pendingResync) {
        pendingResync = false
        publish(WS_RESYNC_EVENT)
      }
      return
    }
    if (msg.type === 'PONG') return
    publish(msg.type, msg.data)
  }

  function scheduleReconnect() {
    clearTimeout(reconnectTimer)
    const delay = computeReconnectDelay(retry.value)
    retry.value += 1
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null
      if (!manualClose) openSocket()
    }, delay)
  }

  function onClose(code) {
    stopHeartbeat()
    if (manualClose) return
    status.value = 'closed'
    if (code === WS_CLOSE_UNAUTHORIZED) {
      // 令牌失效或账号不可用：不重连，交给应用层处理登录态
      manualClose = true
      publish(WS_UNAUTHORIZED_EVENT)
      return
    }
    scheduleReconnect()
  }

  function openSocket() {
    status.value = 'connecting'
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:'
    const ws = new WebSocket(`${proto}//${location.host}/ws`)
    socket = ws
    ws.onopen = () => {
      if (socket !== ws) return
      status.value = 'open'
      retry.value = 0
      // 只有重连成功才在 AUTH_OK 后广播 resync（首次连接时页面已自行加载数据）
      pendingResync = wasOpened
      wasOpened = true
      send({ type: 'AUTH', token })
      startHeartbeat()
    }
    ws.onmessage = (ev) => {
      if (socket === ws) onMessage(ev.data)
    }
    ws.onclose = (ev) => {
      if (socket !== ws) return
      socket = null
      onClose(ev.code)
    }
    ws.onerror = () => {
      // 错误随即触发 close，重连在 close 中处理
    }
  }

  function teardown() {
    stopHeartbeat()
    clearTimeout(reconnectTimer)
    reconnectTimer = null
    if (socket) {
      const current = socket
      socket = null
      current.close()
    }
  }

  // 登录成功后调用；同一令牌已连接时不重复建连
  function connect(newToken) {
    if (!newToken) return
    if (socket && !manualClose && newToken === token) return
    teardown()
    token = newToken
    manualClose = false
    wasOpened = false
    retry.value = 0
    openSocket()
  }

  // 登出或账号失效：关闭连接且不再重连
  function disconnect() {
    manualClose = true
    teardown()
    token = null
    wasOpened = false
    pendingResync = false
    retry.value = 0
    status.value = 'idle'
  }

  // 页面从后台回到前台：通知订阅页重拉数据（旧版教训：切回页面后数据过期）
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && token) publish(WS_RESYNC_EVENT)
    })
  }

  return { status, retry, connect, disconnect, subscribe, publish }
})
