import axios, { AxiosError, AxiosHeaders } from 'axios'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ElMessage } from 'element-plus'
import http, { ApiError, setRequestHooks } from '@/utils/request'

vi.mock('element-plus', () => ({
  ElMessage: { error: vi.fn(), warning: vi.fn() },
}))

// 用 axios 自定义 adapter 模拟后端响应：成功直接返回，错误按 HTTP 状态抛 AxiosError（带 response）
function respond({ status = 200, body, headers = {} }) {
  return async (config) => {
    const response = { data: body, status, statusText: '', headers: new AxiosHeaders(headers), config, request: {} }
    if (status >= 200 && status < 300) return response
    throw new AxiosError(`Request failed with status code ${status}`, AxiosError.ERR_BAD_RESPONSE, config, {}, response)
  }
}

function networkFailure() {
  return async (config) => {
    throw new AxiosError('Network Error', AxiosError.ERR_NETWORK, config)
  }
}

const json = (code, message, data = null) => ({ code, message, data })

let hooks

beforeEach(() => {
  vi.clearAllMocks()
  window.history.pushState({}, '', '/')
  hooks = {
    getToken: vi.fn(() => 'token-abc'),
    onUnauthorized: vi.fn(),
    onAccountDisabled: vi.fn(),
    onChangePassword: vi.fn(),
  }
  setRequestHooks(hooks)
})

// UT-FE：request.js 401/1006/429 分支（SDS 10.4，任务书修正 401 只在 1001 或无 code 时跳转）
describe('请求层成功路径', () => {
  it('成功时解包 Result.data，并附带 Bearer 令牌', async () => {
    let sentAuth
    const adapter = async (config) => {
      sentAuth = config.headers.Authorization
      return respond({ body: json(0, 'success', { id: 7 }) })(config)
    }
    await expect(http.get('/users/me', { adapter })).resolves.toEqual({ id: 7 })
    expect(sentAuth).toBe('Bearer token-abc')
  })

  it('无令牌时不带 Authorization', async () => {
    hooks.getToken.mockReturnValue(null)
    let sentAuth = 'unset'
    await http.get('/stations', {
      adapter: async (config) => {
        sentAuth = config.headers.Authorization
        return respond({ body: json(0, 'success', []) })(config)
      },
    })
    expect(sentAuth).toBeUndefined()
  })

  it('raw 配置返回原始响应体（健康检查不经 Result 包裹）', async () => {
    await expect(
      http.get('/health', { baseURL: '/api', raw: true, adapter: respond({ body: { status: 'UP' } }) }),
    ).resolves.toEqual({ status: 'UP' })
  })

  it('blob 响应原样返回完整响应（二维码 PNG / ZIP）', async () => {
    const blob = new Blob(['png-bytes'], { type: 'image/png' })
    const res = await http.get('/bags/SJB-L-2609-00001-5/qrcode', {
      responseType: 'blob',
      adapter: respond({ body: blob, headers: { 'content-disposition': 'attachment; filename="x.png"' } }),
    })
    expect(res.data).toBe(blob)
    expect(res.headers.get('content-disposition')).toBe('attachment; filename="x.png"')
  })
})

describe('请求层错误分支', () => {
  it('401 + 1001：清登录态并带 redirect 跳转登录页', async () => {
    window.history.pushState({}, '', '/m/orders')
    await expect(http.get('/orders/mine', { adapter: respond({ status: 401, body: json(1001, '令牌无效') }) })).rejects.toMatchObject({
      name: 'ApiError',
      code: 1001,
    })
    expect(hooks.onUnauthorized).toHaveBeenCalledWith('/m/orders')
    expect(ElMessage.error).not.toHaveBeenCalled()
  })

  it('401 无 code（如网关返回）同样视为未登录', async () => {
    await expect(http.get('/x', { adapter: respond({ status: 401, body: '' }) })).rejects.toBeInstanceOf(ApiError)
    expect(hooks.onUnauthorized).toHaveBeenCalledTimes(1)
  })

  it('401 + 1002（密码错误）只提示，不清登录态也不跳转', async () => {
    await expect(
      http.post('/auth/login', {}, { adapter: respond({ status: 401, body: json(1002, '手机号或密码错误') }) }),
    ).rejects.toMatchObject({ code: 1002, message: '手机号或密码错误' })
    expect(hooks.onUnauthorized).not.toHaveBeenCalled()
    expect(ElMessage.error).toHaveBeenCalledWith('手机号或密码错误')
  })

  it('1003 / 1004 只提示，不跳转', async () => {
    await expect(
      http.post('/auth/login', {}, { adapter: respond({ status: 401, body: json(1003, '账号已锁定') }) }),
    ).rejects.toMatchObject({ code: 1003 })
    await expect(
      http.post('/auth/login', {}, { adapter: respond({ status: 400, body: json(1004, '验证码错误或已过期') }) }),
    ).rejects.toMatchObject({ code: 1004 })
    expect(hooks.onUnauthorized).not.toHaveBeenCalled()
    expect(ElMessage.error).toHaveBeenNthCalledWith(1, '账号已锁定')
    expect(ElMessage.error).toHaveBeenNthCalledWith(2, '验证码错误或已过期')
  })

  it('1005 账号已禁用：清登录态并提示', async () => {
    await expect(http.get('/users/me', { adapter: respond({ status: 401, body: json(1005, '账号已禁用') }) })).rejects.toMatchObject({
      code: 1005,
    })
    expect(hooks.onAccountDisabled).toHaveBeenCalledTimes(1)
    expect(hooks.onUnauthorized).not.toHaveBeenCalled()
    expect(ElMessage.error).toHaveBeenCalledWith('账号已禁用')
  })

  it('1006 须先修改密码：跳改密页，不弹提示', async () => {
    await expect(http.get('/x', { adapter: respond({ status: 403, body: json(1006, '须先修改初始密码') }) })).rejects.toMatchObject({
      code: 1006,
    })
    expect(hooks.onChangePassword).toHaveBeenCalledTimes(1)
    expect(ElMessage.error).not.toHaveBeenCalled()
  })

  it('429 与 5001 统一提示"操作过于频繁"', async () => {
    await expect(http.get('/x', { adapter: respond({ status: 429, body: '' }) })).rejects.toBeInstanceOf(ApiError)
    await expect(http.get('/x', { adapter: respond({ status: 429, body: json(5001, '请求过于频繁') }) })).rejects.toBeInstanceOf(ApiError)
    expect(ElMessage.warning).toHaveBeenCalledTimes(2)
    expect(ElMessage.warning).toHaveBeenCalledWith('操作过于频繁，请稍后再试')
  })

  it('silent 关闭统一提示，但仍 reject 且保留错误码', async () => {
    const err = await http
      .post('/bags/stock-in', {}, { silent: true, adapter: respond({ status: 409, body: json(4003, '站点可用库存不足') }) })
      .catch((e) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err.code).toBe(4003)
    expect(ElMessage.error).not.toHaveBeenCalled()
  })

  it('后端中文 message 优先显示；英文报文不显示', async () => {
    await http
      .post('/x', {}, { adapter: respond({ status: 400, body: json(3001, 'must not be null') }) })
      .catch(() => {})
    expect(ElMessage.error).toHaveBeenLastCalledWith('提交的信息有误，请检查后重试')
    await http
      .post('/x', {}, { adapter: respond({ status: 400, body: json(3001, '手机号格式不正确') }) })
      .catch(() => {})
    expect(ElMessage.error).toHaveBeenLastCalledWith('手机号格式不正确')
  })

  it('无响应（网络错误）给网络异常文案，code 为 -1', async () => {
    const err = await http.get('/stations', { adapter: networkFailure() }).catch((e) => e)
    expect(err.code).toBe(-1)
    expect(err.message).toBe('网络异常，请检查网络后重试')
    expect(ElMessage.error).toHaveBeenCalledWith('网络异常，请检查网络后重试')
  })

  it('主动取消的请求不提示、不当作错误处理', async () => {
    const cancelled = new axios.CanceledError('canceled')
    await expect(
      http.get('/stations', {
        adapter: async () => {
          throw cancelled
        },
      }),
    ).rejects.toBe(cancelled)
    expect(ElMessage.error).not.toHaveBeenCalled()
  })
})

describe('blob 错误体', () => {
  it('二维码接口返回的 JSON 错误体被解析（3001）', async () => {
    const errBlob = new Blob([JSON.stringify(json(3001, '批次号格式不正确'))], { type: 'application/json' })
    const err = await http
      .get('/bags/qrcodes', { responseType: 'blob', adapter: respond({ status: 400, body: errBlob }) })
      .catch((e) => e)
    expect(err.code).toBe(3001)
    expect(err.message).toBe('批次号格式不正确')
    expect(ElMessage.error).toHaveBeenCalledWith('批次号格式不正确')
  })

  it('blob 形式的 401 错误体同样触发未登录处理', async () => {
    const errBlob = new Blob([JSON.stringify(json(1001, '令牌无效'))], { type: 'application/json' })
    await http
      .get('/bags/SJB-L-2609-00001-5/qrcode', { responseType: 'blob', adapter: respond({ status: 401, body: errBlob }) })
      .catch(() => {})
    expect(hooks.onUnauthorized).toHaveBeenCalledTimes(1)
  })

  it('非 JSON 错误体回退为兜底文案', async () => {
    const errBlob = new Blob(['<html>502</html>'], { type: 'text/html' })
    const err = await http
      .get('/bags/qrcodes', { responseType: 'blob', adapter: respond({ status: 502, body: errBlob }) })
      .catch((e) => e)
    expect(err.message).toBe('操作失败，请稍后重试')
  })
})
