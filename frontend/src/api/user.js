// 用户（基线 6 用户 8 个端点；路径以 UserController 为准）
import http from '@/utils/request'

/** GET /users/me 本人信息，返回 UserVO */
export function getMe(config) {
  return http.get('/users/me', config)
}

/** PUT /users/me 修改昵称。body: UpdateProfileReq {nickname} */
export function updateMe(data, config) {
  return http.put('/users/me', data, config)
}

/** PUT /users/me/password 修改密码（token_version+1）。body: ChangePasswordReq {oldPassword, newPassword} */
export function changePassword(data, config) {
  return http.put('/users/me/password', data, config)
}

/** GET /users 用户列表。query: {role, status, phone, pageNum, pageSize}，返回 PageResult<UserVO> */
export function listUsers(params, config) {
  return http.get('/users', { ...config, params })
}

/** POST /users 创建站点管理员或平台管理员。body: CreateUserReq {phone, nickname, role, stationId}，返回 UserCreatedVO {id, phone, initialPassword} */
export function createUser(data, config) {
  return http.post('/users', data, config)
}

/** PUT /users/{id} 修改昵称、角色、绑定站点。body: UpdateUserReq {nickname, role, stationId} */
export function updateUser(id, data, config) {
  return http.put(`/users/${encodeURIComponent(id)}`, data, config)
}

/** PUT /users/{id}/status 启用或禁用。body: UpdateStatusReq {status: ENABLED|DISABLED} */
export function updateUserStatus(id, data, config) {
  return http.put(`/users/${encodeURIComponent(id)}/status`, data, config)
}

/** POST /users/{id}/password-reset 重置为随机初始密码（只返回一次），返回 UserCreatedVO {id, phone, initialPassword} */
export function resetUserPassword(id, config) {
  return http.post(`/users/${encodeURIComponent(id)}/password-reset`, undefined, config)
}
