// 认证（基线 6 认证 4 个端点；路径以 AuthController 为准）
import http from '@/utils/request'

/** GET /auth/captcha 获取图形验证码，返回 {captchaId, imageBase64} */
export function getCaptcha(config) {
  return http.get('/auth/captcha', config)
}

/** POST /auth/register 注册。body: RegisterReq {phone, password, nickname, captchaId, captchaCode} */
export function register(data, config) {
  return http.post('/auth/register', data, config)
}

/** POST /auth/login 登录。body: LoginReq {phone, password, captchaId, captchaCode}，返回 LoginVO {token, expiresIn, user} */
export function login(data, config) {
  return http.post('/auth/login', data, config)
}

/** POST /auth/logout 登出，jti 入黑名单 */
export function logout(config) {
  return http.post('/auth/logout', undefined, config)
}
