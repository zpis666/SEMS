import { defineStore } from 'pinia'
import { getMe } from '@/api/user'
import { login as loginApi, logout as logoutApi } from '@/api/auth'
import { useWsStore } from '@/stores/ws'

// 登录态（SDS 10.3、7.1.5）：token 镜像到 sessionStorage（不写浏览器持久存储、不写 Cookie）
const TOKEN_KEY = 'sems.token'

// 角色首页（SDS 10.2、基线第 8 章）
const HOME_PATH = {
  USER: '/m/home',
  STATION_ADMIN: '/station/workbench',
  PLATFORM_ADMIN: '/platform/dashboard',
}

function readToken() {
  try {
    return sessionStorage.getItem(TOKEN_KEY)
  } catch {
    // 隐私模式或站点数据被禁用时读取会抛错，视为未登录
    return null
  }
}

function writeToken(token) {
  try {
    if (token) sessionStorage.setItem(TOKEN_KEY, token)
    else sessionStorage.removeItem(TOKEN_KEY)
  } catch {
    // 存储不可用时只影响刷新保持登录，不影响本次会话
  }
}

// 后端 LoginVO.user / UserVO → 前端 profile（字段名与 DTO 逐字一致）
function toProfile(u) {
  return {
    id: u.id,
    phone: u.phone,
    nickname: u.nickname,
    role: u.role,
    stationId: u.stationId ?? null,
    mustChangePassword: u.mustChangePassword === true,
  }
}

export const useUserStore = defineStore('user', {
  state: () => ({
    token: readToken(),
    profile: null,
  }),

  getters: {
    role: (state) => state.profile?.role ?? null,
    homePath: (state) => HOME_PATH[state.profile?.role] ?? '/login',
  },

  actions: {
    // config 透传给接口（登录页传 { silent: true }，错误在页面内联展示）
    async login(form, config) {
      const res = await loginApi(form, config)
      this.token = res.token
      this.profile = toProfile(res.user)
      writeToken(res.token)
      useWsStore().connect(res.token)
      return this.profile
    },

    async fetchMe(config) {
      const me = await getMe(config)
      this.profile = toProfile(me)
      // 刷新页面后恢复连接（SDS 7.3.5：登录成功后建立连接）
      if (this.token) useWsStore().connect(this.token)
      return this.profile
    },

    // 调接口撤销令牌；失败也清本地（网络异常时仍应退出）
    async logout() {
      try {
        await logoutApi({ silent: true })
      } catch {
        // 忽略，继续清理本地状态
      }
      this.clear()
    },

    clear() {
      this.token = null
      this.profile = null
      writeToken(null)
      useWsStore().disconnect()
    },
  },
})
