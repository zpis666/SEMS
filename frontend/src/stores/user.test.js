import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { login as loginApi, logout as logoutApi } from '@/api/auth'
import { getMe } from '@/api/user'
import { useUserStore } from '@/stores/user'
import { useWsStore } from '@/stores/ws'

vi.mock('@/api/auth', () => ({ login: vi.fn(), logout: vi.fn() }))
vi.mock('@/api/user', () => ({ getMe: vi.fn() }))

class SilentWebSocket {
  constructor() {
    this.readyState = 0
  }
  send() {}
  close() {}
}

beforeEach(() => {
  vi.clearAllMocks()
  sessionStorage.clear()
  vi.stubGlobal('WebSocket', SilentWebSocket)
  setActivePinia(createPinia())
})

afterEach(() => {
  vi.unstubAllGlobals()
})

// UT-FE：user store（SDS 10.3、7.1.5）：令牌镜像 sessionStorage，不写 localStorage
describe('user store', () => {
  const loginVO = {
    token: 'tok-2',
    expiresIn: 7200,
    user: { id: 9, phone: '13900000001', nickname: '演示', role: 'USER', stationId: null, mustChangePassword: false },
  }

  it('登录后保存令牌到 sessionStorage，并映射 profile 与角色首页', async () => {
    loginApi.mockResolvedValue(loginVO)
    const store = useUserStore()
    await store.login({ phone: '13900000001', password: 'x', captchaId: 'c', captchaCode: 'd' }, { silent: true })

    expect(loginApi).toHaveBeenCalledWith(expect.any(Object), { silent: true })
    expect(sessionStorage.getItem('sems.token')).toBe('tok-2')
    expect(localStorage.getItem('sems.token')).toBeNull()
    expect(store.profile).toEqual({
      id: 9,
      phone: '13900000001',
      nickname: '演示',
      role: 'USER',
      stationId: null,
      mustChangePassword: false,
    })
    expect(store.homePath).toBe('/m/home')
  })

  it('三种角色的首页路径', async () => {
    const store = useUserStore()
    store.profile = { role: 'STATION_ADMIN' }
    expect(store.homePath).toBe('/station/workbench')
    store.profile = { role: 'PLATFORM_ADMIN' }
    expect(store.homePath).toBe('/platform/dashboard')
    store.profile = null
    expect(store.homePath).toBe('/login')
  })

  it('刷新页面后从 sessionStorage 恢复令牌，fetchMe 补齐资料并恢复 WebSocket 连接', async () => {
    sessionStorage.setItem('sems.token', 'tok-restored')
    setActivePinia(createPinia())
    getMe.mockResolvedValue({
      id: 1,
      phone: '13800000001',
      nickname: '站管',
      role: 'STATION_ADMIN',
      stationId: 1,
      status: 'ENABLED',
      mustChangePassword: false,
    })
    const store = useUserStore()
    expect(store.token).toBe('tok-restored')
    const connect = vi.spyOn(useWsStore(), 'connect')

    await store.fetchMe()
    expect(store.role).toBe('STATION_ADMIN')
    expect(store.profile.stationId).toBe(1)
    expect(connect).toHaveBeenCalledWith('tok-restored')
  })

  it('clear 清除令牌与资料，并断开 WebSocket', () => {
    sessionStorage.setItem('sems.token', 'tok-3')
    setActivePinia(createPinia())
    const store = useUserStore()
    store.profile = { role: 'USER' }
    const disconnect = vi.spyOn(useWsStore(), 'disconnect')

    store.clear()
    expect(store.token).toBeNull()
    expect(store.profile).toBeNull()
    expect(sessionStorage.getItem('sems.token')).toBeNull()
    expect(disconnect).toHaveBeenCalledTimes(1)
  })

  it('logout 即使接口失败也清理本地状态', async () => {
    logoutApi.mockRejectedValue(new Error('网络异常'))
    sessionStorage.setItem('sems.token', 'tok-4')
    setActivePinia(createPinia())
    const store = useUserStore()
    store.profile = { role: 'USER' }

    await store.logout()
    expect(logoutApi).toHaveBeenCalledWith({ silent: true })
    expect(store.token).toBeNull()
    expect(sessionStorage.getItem('sems.token')).toBeNull()
  })
})
