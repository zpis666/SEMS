import axios from 'axios'
import { ElMessage } from 'element-plus'
import { errorText, NETWORK_CODE } from '@/constants/errors'

// 统一请求层（SDS 10.4，并修正 401 分支：只有 1001 或无 code 的 401 才清登录态并跳转，
// 否则登录页无法显示"密码错误"）

export class ApiError extends Error {
  constructor(code, message, data) {
    super(errorText(code, message))
    this.name = 'ApiError'
    this.code = code
    this.rawMessage = message
    this.data = data
  }
}

// 认证相关副作用由 main.js 注入，避免 request → store → api → request 的循环依赖
const hooks = {
  getToken: () => null,
  onUnauthorized: () => {}, // 1001 或无 code 的 401：清登录态，带 redirect 跳登录
  onAccountDisabled: () => {}, // 1005：清登录态并跳登录
  onChangePassword: () => {}, // 1006：跳修改密码页
}

export function setRequestHooks(next) {
  Object.assign(hooks, next)
}

const http = axios.create({ baseURL: '/api/v1', timeout: 15000 })

http.interceptors.request.use((config) => {
  const token = hooks.getToken()
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

http.interceptors.response.use(
  (res) => {
    // 二维码 PNG / ZIP：原样返回完整响应，调用方取 data 与 Content-Disposition
    if (res.config.responseType === 'blob') return res
    // 非 Result 包裹的接口（/api/health）
    if (res.config.raw) return res.data
    return res.data?.data
  },
  async (err) => {
    if (axios.isCancel(err)) return Promise.reject(err)

    const config = err.config ?? {}
    const response = err.response
    const status = response?.status
    const body = await parseBody(response)
    const hasBodyCode = typeof body?.code === 'number'
    const code = hasBodyCode ? body.code : response ? status : NETWORK_CODE
    const message = body?.message
    const silent = config.silent === true

    if (code === 1001 || (status === 401 && !hasBodyCode)) {
      hooks.onUnauthorized(currentPath())
    } else if (code === 1005) {
      hooks.onAccountDisabled()
      if (!silent) ElMessage.error(errorText(code, message))
    } else if (code === 1006) {
      hooks.onChangePassword()
    } else if (status === 429 || code === 5001) {
      if (!silent) ElMessage.warning('操作过于频繁，请稍后再试')
    } else if (!silent) {
      ElMessage.error(errorText(code, message))
    }
    return Promise.reject(new ApiError(code, message, body?.data))
  },
)

// 错误体也可能是 blob（二维码/ZIP 接口的错误仍为 JSON），统一解析为对象
async function parseBody(response) {
  const data = response?.data
  if (data == null) return null
  if (typeof Blob !== 'undefined' && data instanceof Blob) {
    return safeJson(await readBlobText(data))
  }
  if (typeof data === 'string') return safeJson(data)
  return typeof data === 'object' ? data : null
}

function safeJson(text) {
  try {
    const parsed = JSON.parse(text)
    return parsed && typeof parsed === 'object' ? parsed : null
  } catch {
    return null
  }
}

function readBlobText(blob) {
  if (typeof blob.text === 'function') return blob.text()
  // 部分 jsdom 环境没有 Blob.text，回退到 FileReader
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsText(blob)
  })
}

// 登录后回跳用：当前完整路径；登录页自身不作为回跳目标（由 main.js 处理）
function currentPath() {
  const { pathname, search, hash } = window.location
  return `${pathname}${search}${hash}`
}

export default http
